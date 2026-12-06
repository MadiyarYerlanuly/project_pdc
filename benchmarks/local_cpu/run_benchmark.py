#!/usr/bin/env python3
"""Local CPU benchmark: base-36 generation and complete SHA-256 comparisons."""
import argparse
import csv
import datetime
import os
from pathlib import Path
import platform
import shlex
import shutil
import statistics
import subprocess
import sys
import tempfile
import time
import uuid
from publish_results import publish, source_details

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
KEYSPACE = 36 ** 5


def compile_program(output):
    selected = shlex.split(os.environ.get("CC", ""))
    if selected:
        compiler = selected
    else:
        compiler = [shutil.which("cc") or shutil.which("gcc") or ""]
    if not compiler[0]:
        raise RuntimeError("No C compiler found. Install a C compiler; see benchmarks/local_cpu/README.md.")
    common = compiler + ["-O3", "-std=c11", str(HERE / "benchmark.c"),
                         str(ROOT / "src_w6_w7/src/sha256_serial.c"), "-o", str(output)]
    options = [["-fopenmp"]]
    if sys.platform == "darwin" and shutil.which("brew"):
        prefix = subprocess.run(["brew", "--prefix", "libomp"], capture_output=True, text=True)
        libomp = Path(prefix.stdout.strip()) if prefix.returncode == 0 else None
        if libomp and (libomp / "include/omp.h").exists():
            options.insert(0, ["-Xpreprocessor", "-fopenmp", "-I" + str(libomp / "include"),
                               "-L" + str(libomp / "lib"), "-lomp",
                               "-Wl,-rpath," + str(libomp / "lib")])
    errors = []
    for flags in options + [[]]:
        cmd = common + flags
        result = subprocess.run(cmd, text=True, capture_output=True)
        if result.returncode == 0:
            version = subprocess.run(compiler + ["--version"], text=True, capture_output=True)
            return bool(flags), " ".join(cmd), (version.stdout or version.stderr).splitlines()[0]
        errors.append(result.stderr)
    raise RuntimeError("Compilation failed:\n" + "\n".join(errors))


def invoke(exe, mode, count, threads, start):
    begin = time.perf_counter()
    p = subprocess.run([str(exe), mode, str(count), str(threads), str(start)],
                       text=True, capture_output=True, check=True)
    elapsed = time.perf_counter() - begin
    checksum, matches, actual = map(int, p.stdout.strip().split(","))
    if actual != threads:
        raise RuntimeError(f"Requested {threads} threads, runtime used {actual}; benchmark stopped.")
    return elapsed, checksum, matches


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repeats", type=int, default=5)
    p.add_argument("--generation-count", type=int, default=10000000)
    p.add_argument("--hash-count", type=int, default=1000000)
    p.add_argument("--start", type=int, default=10000000)
    p.add_argument("--threads", default="auto", help="comma-separated thread counts, e.g. 1,2,4")
    p.add_argument("--output-dir", type=Path, default=Path("benchmark_results"))
    p.add_argument("--label", default="", help="your name or laptop identifier (required for publishing)")
    p.add_argument("--local-only", action="store_true", help="save locally without publishing to GitHub")
    p.add_argument("--publish-existing", type=Path, metavar="CSV", help="publish a previously saved local CSV and exit")
    args = p.parse_args()
    if args.publish_existing:
        if args.local_only:
            p.error("--publish-existing and --local-only cannot be combined")
        publish(args.publish_existing, ROOT)
        return
    if not args.local_only and not args.label.strip():
        p.error("--label is required when publishing; for example --label Atabek")
    if args.repeats < 1 or args.start < 0 or min(args.generation_count, args.hash_count) < 1 or args.start + max(args.generation_count, args.hash_count) > KEYSPACE:
        p.error(f"counts must be positive and ranges must end at or before {KEYSPACE}; repeats >= 1")
    try:
        threads = ([1, 2, 4] if args.threads == "auto" else [int(x) for x in args.threads.split(",")])
        if not threads or min(threads) < 1 or len(set(threads)) != len(threads) or 1 not in threads:
            raise ValueError()
    except ValueError:
        p.error("--threads must be distinct positive integers including 1")
    if args.threads == "auto":
        threads = [n for n in threads if n <= (os.cpu_count() or 1)]

    with tempfile.TemporaryDirectory(prefix="pdc-benchmark-") as td:
        exe = Path(td) / ("benchmark.exe" if os.name == "nt" else "benchmark")
        openmp, command, compiler = compile_program(exe)
        print(f"Compiler: {compiler}\nOpenMP: {'enabled' if openmp else 'not available: serial only'}")
        print("Timing includes process startup; use long enough workloads to make it negligible.")
        if not openmp:
            if args.threads != "auto" and threads != [1]:
                raise RuntimeError("Multiple threads requested but OpenMP compilation failed. See README.")
            threads = [1]
        subprocess.run([str(exe), "selftest"], check=True)
        cases = [("generation", "decode", "g0", args.generation_count, 1),
                 ("generation", "incremental", "g1", args.generation_count, 1),
                 ("sha256", "decode", "h0", args.hash_count, 1)]
        cases += [("sha256", "incremental", "h1", args.hash_count, n) for n in threads]
        rows, references, medians = [], {}, {}
        print("Warming up and running trials...")
        for workload, method, mode, count, n in cases:
            invoke(exe, mode, count, n, args.start)
            for trial in range(1, args.repeats + 1):
                elapsed, checksum, matches = invoke(exe, mode, count, n, args.start)
                ref = references.setdefault(workload, (checksum, matches))
                if (checksum, matches) != ref:
                    raise RuntimeError(f"Validation mismatch for {workload}, {method}, {n} threads")
                rows.append(dict(workload=workload, method=method, threads=n, trial=trial,
                                 start=args.start, candidates=count, elapsed_seconds=f"{elapsed:.9f}",
                                 throughput_per_second=f"{count / elapsed:.3f}", checksum=checksum, matches=matches))
            times = [float(r["elapsed_seconds"]) for r in rows if r["workload"] == workload and r["method"] == method and r["threads"] == n]
            median = statistics.median(times)
            medians[(workload, method, n)] = median
            print(f"{workload:10} {method:11} threads={n:<3} median={median:.4f}s  range={min(times):.4f}–{max(times):.4f}s  {count/median/1e6:.2f} M/s")
        print("\nMedian speedup: decode / incremental")
        for workload in ("generation", "sha256"):
            ratio = medians[(workload, "decode", 1)] / medians[(workload, "incremental", 1)]
            print(f"{workload}: {ratio:.2f}x at one thread")
        print("SHA-256 incremental scaling relative to one thread:")
        baseline = medians[("sha256", "incremental", 1)]
        for n in sorted(threads):
            speedup = baseline / medians[("sha256", "incremental", n)]
            print(f"  {n} thread(s): {speedup:.2f}x; efficiency {100*speedup/n:.1f}%")
        now = datetime.datetime.now(datetime.timezone.utc)
        stamp = now.strftime("%Y%m%dT%H%M%SZ")
        run_id = uuid.uuid4().hex
        revision, dirty = source_details(ROOT)
        args.output_dir.mkdir(parents=True, exist_ok=True)
        out = args.output_dir / f"local_benchmark_{stamp}_{run_id[:8]}.csv"
        metadata = dict(run_id=run_id, run_utc=now.isoformat(), source_revision=revision, source_dirty=dirty,
                        laptop_label=args.label.strip(), platform=platform.platform(), machine=platform.machine(), processor=platform.processor(),
                        logical_cpus=os.cpu_count(), compiler=compiler, compile_command=command,
                        openmp=openmp, block_size=65536)
        with out.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]) + list(metadata))
            writer.writeheader()
            writer.writerows([dict(row, **metadata) for row in rows])
        print(f"\nRaw trials saved to {out.resolve()}")
        print("Compare median times only within the same workload. These are local CPU tests, not cluster results.")
        if not args.local_only:
            print("Publishing results to the team's shared GitHub CSV...")
            try:
                publish(out, ROOT)
            except (RuntimeError, OSError) as exc:
                raise RuntimeError(f"Results remain saved locally at {out.resolve()}.\n"
                                   f"To retry: python3 benchmarks/local_cpu/run_benchmark.py --publish-existing {shlex.quote(str(out.resolve()))}\n{exc}") from exc


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError, OSError) as exc:
        print(f"Benchmark failed: {exc}", file=sys.stderr)
        sys.exit(1)
