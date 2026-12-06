#!/usr/bin/env python3
"""
Paper [1] Fault-Tolerance & Replication Benchmark Suite (Joshi & Vadhiyar, 2025/2026)
"FTHP-MPI: Towards Providing Replication-based Fault Tolerance in a Fault-Intolerant Native MPI Library"

Collects measurements on each teammate's laptop to reproduce:
  - Table 1 (Page 10): Optimal Checkpointing Interval via Young-Daly Formula tau_opt = sqrt(2 * mu * C)
    under Weibull(shape = 0.7) failure distributions.
  - Fig. 8 (Page 11): Application Efficiency (%) across 1, 2, 4, 5 nodes comparing:
      * Pure Checkpointing (Global Rollback)
      * Full Replication (Dual Redundancy N = M -> 50% efficiency ceiling)
      * Hybrid Partial Replication + Incremental Checkpointing (Our Mini-Spark: Shadow Master + 500ms cursor)
  - Fig. 9 (Page 11): Percentage of Time Spent Breakdown (Useful Work, Checkpoint Creation,
    Restore/Communicator Shrinking, Rollback Regression, Log Removal).
"""
import argparse
import csv
import datetime
import os
from pathlib import Path
import platform
import random
import shlex
import shutil
import statistics
import subprocess
import sys
import tempfile
import uuid

from publish_paper1 import FIELDS, publish, source_revision

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent


def compile_engine(output):
    selected = shlex.split(os.environ.get("CC", ""))
    compiler = selected if selected else [shutil.which("cc") or shutil.which("gcc") or shutil.which("clang") or ""]
    if not compiler[0]:
        raise RuntimeError("No C compiler found. Install gcc/clang or run in WSL Ubuntu.")
    common = compiler + [
        "-O3", "-std=c11",
        str(HERE / "paper1_engine.c"),
        str(ROOT / "src_w6_w7/src/sha256_serial.c"),
        "-lm", "-o", str(output)
    ]
    options = [["-fopenmp"]]
    if sys.platform == "darwin" and shutil.which("brew"):
        prefix = subprocess.run(["brew", "--prefix", "libomp"], capture_output=True, text=True)
        libomp = Path(prefix.stdout.strip()) if prefix.returncode == 0 else None
        if libomp and (libomp / "include/omp.h").exists():
            options.insert(0, [
                "-Xpreprocessor", "-fopenmp",
                "-I" + str(libomp / "include"),
                "-L" + str(libomp / "lib"), "-lomp",
                "-Wl,-rpath," + str(libomp / "lib")
            ])
    for flags in options + [[]]:
        cmd = common + flags
        res = subprocess.run(cmd, text=True, capture_output=True)
        if res.returncode == 0:
            ver = subprocess.run(compiler + ["--version"], text=True, capture_output=True)
            first_line = (ver.stdout or ver.stderr or "cc").splitlines()[0]
            return bool(flags), first_line
    raise RuntimeError("Failed to compile paper1_engine.c")


def sample_weibull_mtbf(scale_ms, shape=0.7, samples=12):
    """Samples failure intervals from a Weibull distribution of shape 0.7 (Paper [1] Sec. 7, p. 10)."""
    rng = random.Random(2026)
    vals = [rng.weibullvariate(scale_ms, shape) for _ in range(samples)]
    return round(statistics.mean(vals), 2)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--label", default="", help="Your name (e.g. --label Madiyar)")
    ap.add_argument("--repeats", type=int, default=3)
    ap.add_argument("--local-only", action="store_true")
    ap.add_argument("--publish-existing", type=Path, metavar="CSV")
    args = ap.parse_args()

    if args.publish_existing:
        publish(args.publish_existing, ROOT)
        return
    if not args.local_only and not args.label.strip():
        ap.error("--label is required (for example: --label Madiyar)")

    label = args.label.strip() or "LocalLaptop"
    if label.lower() == "yourname":
        git_user = subprocess.run(["git", "config", "--get", "user.name"], cwd=ROOT, text=True, capture_output=True).stdout.strip()
        if git_user and git_user.lower() != "your name":
            label = git_user.split()[0]
            print(f"[Auto-Fix] Replaced placeholder 'YourName' with your Git user name: '{label}'")
        else:
            ap.error("Please replace 'YourName' with your real name, e.g. --label Atabek")

    run_id = uuid.uuid4().hex
    run_utc = datetime.datetime.now(datetime.timezone.utc).isoformat()
    rev = source_revision(ROOT)
    logical_cpus = os.cpu_count() or 4
    plat_str = platform.platform()

    rows = []

    with tempfile.TemporaryDirectory(prefix="pdc-paper1-") as td:
        exe = Path(td) / ("paper1_engine.exe" if os.name == "nt" else "paper1_engine")
        openmp, compiler = compile_engine(exe)
        active_threads = max(1, logical_cpus - 2) if (openmp and logical_cpus > 2) else (logical_cpus if openmp else 1)

        print("==========================================================================")
        print(f" PAPER [1] FTHP-MPI FAULT-TOLERANCE BENCHMARK SUITE — Laptop: {label}")
        print("==========================================================================")
        print(f" Compiler : {compiler}")
        print(f" OpenMP   : {'enabled (' + str(active_threads) + ' Anti-Choke threads)' if openmp else 'serial (1 thread)'}")

        # --------------------------------------------------------------------
        # 1. TABLE 1 (Page 10): Young-Daly Optimal Checkpoint Intervals
        #    MTBF halves as node count doubles (Paper [1] Sec. 7, p. 10)
        # --------------------------------------------------------------------
        print("\n[Table 1 -> Paper 1 p. 10] Young-Daly Optimal Checkpoint Interval (Weibull shape=0.7):")
        print("  Nodes | Weibull MTBF (mu) | Ckpt Cost (C) | Young-Daly Optimal Interval sqrt(2*mu*C)")
        print("  ------+-------------------+---------------+------------------------------------------")
        node_scales = [(1, 4000.0, 0), (2, 2000.0, 1), (4, 1000.0, 2), (5, 800.0, 3)]

        for nodes, base_mtbf, _ in node_scales:
            w_mtbf = sample_weibull_mtbf(base_mtbf, shape=0.7)
            c_list, tau_list = [], []
            for trial in range(1, args.repeats + 1):
                p = subprocess.run([str(exe), "young_daly", str(active_threads), str(nodes), f"{w_mtbf:.3f}"],
                                   text=True, capture_output=True, check=True)
                mu_v, c_v, tau_v, _ = map(float, p.stdout.strip().split(","))
                c_list.append(c_v)
                tau_list.append(tau_v)
                rows.append({
                    "run_id": run_id, "run_utc": run_utc, "source_revision": rev, "laptop_label": label,
                    "experiment": "E1_YoungDaly_Table1", "figure_ref": "Table1_YoungDaly",
                    "strategy": "Coordinated_Ckpt", "nodes": nodes, "failures_injected": 0,
                    "weibull_mtbf_ms": round(mu_v, 2), "ckpt_create_c_ms": round(c_v, 3),
                    "young_daly_tau_ms": round(tau_v, 2), "trial": trial,
                    "useful_work_ms": 0.0, "ckpt_overhead_ms": round(c_v, 3),
                    "restore_shrink_ms": 0.0, "rollback_ms": 0.0, "log_removal_ms": 0.0,
                    "total_time_ms": round(tau_v, 2),
                    "useful_pct": 100.0, "ckpt_pct": 0.0, "restore_pct": 0.0, "rollback_pct": 0.0, "log_pct": 0.0,
                    "cluster_throughput_mhs": 0.0, "application_efficiency_pct": 100.0,
                    "platform": plat_str, "compiler": compiler, "openmp": openmp
                })
            print(f"    {nodes:2d}  |     {w_mtbf:8.2f} ms   |    {statistics.median(c_list):6.2f} ms  |               {statistics.median(tau_list):8.2f} ms")

        # --------------------------------------------------------------------
        # 2. FIG. 8 & FIG. 9 (Page 11): Efficiency & Time Distribution Breakdown
        # --------------------------------------------------------------------
        print("\n[Fig. 8 & Fig. 9 -> Paper 1 p. 11] Efficiency & Time Distribution Under Weibull Failures:")
        strategies = [
            ("pure_ckpt",   "Pure_Checkpointing"),
            ("full_rep",    "Full_Replication_50pct"),
            ("hybrid_fthp", "Hybrid_PartialRep_ShadowMaster")
        ]

        for nodes, base_mtbf, fails in node_scales:
            w_mtbf = sample_weibull_mtbf(base_mtbf, shape=0.7)
            print(f"  --- Scale: {nodes} Nodes ({fails} Weibull Crash Failures Injected) ---")
            for s_code, s_label in strategies:
                eff_list, mhs_list, u_pct_list, rb_pct_list = [], [], [], []
                for trial in range(1, args.repeats + 1):
                    p = subprocess.run(
                        [str(exe), "strategy", s_code, "800000", str(active_threads), str(nodes), str(fails)],
                        text=True, capture_output=True, check=True
                    )
                    u_ms, ck_ms, rs_ms, rb_ms, lg_ms, tot_ms, mhs, eff, _ = map(float, p.stdout.strip().split(","))
                    u_pct  = (u_ms / tot_ms) * 100.0
                    ck_pct = (ck_ms / tot_ms) * 100.0
                    rs_pct = (rs_ms / tot_ms) * 100.0
                    rb_pct = (rb_ms / tot_ms) * 100.0
                    lg_pct = (lg_ms / tot_ms) * 100.0

                    eff_list.append(eff)
                    mhs_list.append(mhs)
                    u_pct_list.append(u_pct)
                    rb_pct_list.append(rb_pct)

                    rows.append({
                        "run_id": run_id, "run_utc": run_utc, "source_revision": rev, "laptop_label": label,
                        "experiment": "E2_Strategy_Comparison", "figure_ref": "Fig8_Fig9",
                        "strategy": s_label, "nodes": nodes, "failures_injected": fails,
                        "weibull_mtbf_ms": round(w_mtbf, 2), "ckpt_create_c_ms": round(ck_ms, 3),
                        "young_daly_tau_ms": 500.0, "trial": trial,
                        "useful_work_ms": round(u_ms, 3), "ckpt_overhead_ms": round(ck_ms, 3),
                        "restore_shrink_ms": round(rs_ms, 3), "rollback_ms": round(rb_ms, 3),
                        "log_removal_ms": round(lg_ms, 3), "total_time_ms": round(tot_ms, 3),
                        "useful_pct": round(u_pct, 2), "ckpt_pct": round(ck_pct, 2),
                        "restore_pct": round(rs_pct, 2), "rollback_pct": round(rb_pct, 2),
                        "log_pct": round(lg_pct, 2),
                        "cluster_throughput_mhs": round(mhs, 2),
                        "application_efficiency_pct": round(eff, 2),
                        "platform": plat_str, "compiler": compiler, "openmp": openmp
                    })
                print(f"    {s_label:30s} | Efficiency: {statistics.median(eff_list):6.2f}% | "
                      f"Useful Work: {statistics.median(u_pct_list):5.1f}% | "
                      f"Rollback Loss: {statistics.median(rb_pct_list):5.1f}% | "
                      f"Cluster: {statistics.median(mhs_list):6.2f} MH/s")

    out_dir = ROOT / "paper1_results"
    out_dir.mkdir(exist_ok=True)
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    local_csv = out_dir / f"paper1_{label}_{stamp}_{run_id[:8]}.csv"
    with local_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)

    print(f"\nSaved {len(rows)} local rows to {local_csv}")
    if not args.local_only:
        publish(local_csv, ROOT)


if __name__ == "__main__":
    main()
