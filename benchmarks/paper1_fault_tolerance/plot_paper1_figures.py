#!/usr/bin/env python3
"""
Generates publication-ready SVG/HTML charts reproducing Paper [1] Table 1, Fig. 8, and Fig. 9
directly from paper1_benchmark/shared_results_paper1.csv!
"""
import csv
from collections import defaultdict
from pathlib import Path
import statistics

HERE = Path(__file__).resolve().parent
CSV_PATH = HERE / "shared_results_paper1.csv"
OUT_HTML = HERE / "Paper1_Reproduced_Figures.html"


def generate_html():
    if not CSV_PATH.exists():
        print("No shared_results_paper1.csv found yet. Run run_paper1_benchmark.py first.")
        return

    with CSV_PATH.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    # 1. Table 1: Young-Daly Optimal Checkpointing Intervals per laptop & node scale
    yd_groups = defaultdict(lambda: defaultdict(list))
    for r in rows:
        if r["experiment"] == "E1_YoungDaly_Table1":
            key = (r["laptop_label"], int(r["nodes"]))
            yd_groups[key]["mu"].append(float(r["weibull_mtbf_ms"]))
            yd_groups[key]["c"].append(float(r["ckpt_create_c_ms"]))
            yd_groups[key]["tau"].append(float(r["young_daly_tau_ms"]))

    table1_tr = ""
    for (lbl, nodes), d in sorted(yd_groups.items()):
        mu = statistics.median(d["mu"])
        c = statistics.median(d["c"])
        tau = statistics.median(d["tau"])
        table1_tr += f"<tr><td><b>{lbl}</b></td><td>{nodes} Nodes</td><td>{mu:.1f} ms</td><td>{c:.2f} ms</td><td><b>{tau:.1f} ms</b></td></tr>\n"

    # 2. Fig. 8: Application Efficiency (%) vs Nodes (1, 2, 4, 5)
    fig8 = defaultdict(lambda: defaultdict(list))
    # 3. Fig. 9: Time Distribution Breakdown (%) at 5 Nodes (3 failures)
    fig9 = defaultdict(lambda: defaultdict(list))

    for r in rows:
        if r["experiment"] == "E2_Strategy_Comparison":
            strat = r["strategy"]
            nodes = int(r["nodes"])
            fig8[strat][nodes].append(float(r["application_efficiency_pct"]))
            if nodes == 5:
                for k in ("useful_pct", "ckpt_pct", "restore_pct", "rollback_pct", "log_pct"):
                    fig9[strat][k].append(float(r[k]))

    # Build Fig. 8 SVG polylines
    x_map = {1: 80, 2: 200, 4: 340, 5: 470}
    strat_meta = [
        ("Pure_Checkpointing", "Pure Checkpointing (Global Rollback)", "#e11d48"),
        ("Full_Replication_50pct", "Full Replication (50% Redundancy)", "#2563eb"),
        ("Hybrid_PartialRep_ShadowMaster", "Our Hybrid (Shadow Master + Incremental Ckpt)", "#16a34a")
    ]
    fig8_lines = ""
    for s_key, s_title, col in strat_meta:
        pts = []
        for n in (1, 2, 4, 5):
            val = statistics.median(fig8[s_key].get(n, [0]))
            x = x_map[n]
            y = 200 - (val / 105.0) * 165.0
            pts.append((x, y, val))
        poly = " ".join(f"{x},{y:.1f}" for x, y, _ in pts)
        fig8_lines += f'<polyline fill="none" stroke="{col}" stroke-width="3" points="{poly}"/>'
        for x, y, val in pts:
            fig8_lines += f'<circle cx="{x}" cy="{y:.1f}" r="4.5" fill="{col}"/>'
            fig8_lines += f'<text x="{x}" y="{y-8:.1f}" font-size="10" font-weight="bold" fill="{col}" text-anchor="middle">{val:.1f}%</text>'

    # Build Fig. 9 Stacked Bars (at 5 Nodes)
    fig9_bars = ""
    comp_colors = [
        ("useful_pct", "Useful Work", "#d946ef"),
        ("restore_pct", "Communicator Shrink/Restore", "#0ea5e9"),
        ("rollback_pct", "Rollback Regression", "#3b82f6"),
        ("ckpt_pct", "Checkpoint Creation", "#eab308"),
        ("log_pct", "Log Removal", "#84cc16")
    ]
    for idx, (s_key, s_short, _) in enumerate([
        ("Pure_Checkpointing", "Pure Checkpointing", ""),
        ("Full_Replication_50pct", "Full Replication", ""),
        ("Hybrid_PartialRep_ShadowMaster", "Our Hybrid (Mini-Spark)", "")
    ]):
        bx = 95 + idx * 155
        y_cur = 200.0
        for k, _, col in comp_colors:
            pct = statistics.median(fig9[s_key].get(k, [0]))
            h = (pct / 100.0) * 165.0
            y_cur -= h
            fig9_bars += f'<rect x="{bx}" y="{y_cur:.1f}" width="58" height="{h:.1f}" fill="{col}" stroke="#222" stroke-width="0.7"/>'
        u_val = statistics.median(fig9[s_key].get("useful_pct", [0]))
        fig9_bars += f'<text x="{bx+29}" y="{y_cur-6:.1f}" font-size="10" font-weight="bold" text-anchor="middle">{u_val:.1f}% Useful</text>'
        fig9_bars += f'<text x="{bx+29}" y="220" font-size="11" font-weight="bold" text-anchor="middle">{s_short}</text>'

    laptops_set = sorted(set(r["laptop_label"] for r in rows))

    html = f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Paper [1] Reproduced Figures — FTHP-MPI Fault Tolerance</title>
<style>
  body {{ font-family: system-ui, sans-serif; max-width: 1080px; margin: 24px auto; padding: 0 16px; color: #1e293b; background: #f8fafc; }}
  h1 {{ color: #0f172a; border-bottom: 2px solid #cbd5e1; padding-bottom: 8px; }}
  .card {{ background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px; margin-bottom: 22px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 10px; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; font-size: 13.5px; }}
  th {{ background: #f1f5f9; }}
  .grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }}
</style>
</head>
<body>
  <h1>Paper [1] Reproduced Experimental Figures (Joshi &amp; Vadhiyar, FTHP-MPI, 2025)</h1>
  <p>Aggregated from <code>benchmarks/paper1_fault_tolerance/shared_results_paper1.csv</code> across laptops: <b>{', '.join(laptops_set)}</b></p>

  <div class="grid">
    <div class="card">
      <h3>Fig. 8 (Reproduced, p. 11): Application Efficiency vs. Node Scale Under Failures</h3>
      <p style="font-size:13px;color:#475569;">Pure Checkpointing degrades under frequent crashes; Full Replication loses 50% to redundancy; Our Hybrid maintains &gt;85% efficiency (Hypothesis H2).</p>
      <svg width="100%" viewBox="0 0 540 245">
        <line x1="50" y1="200" x2="510" y2="200" stroke="#333" stroke-width="1.5"/>
        <line x1="50" y1="30" x2="50" y2="200" stroke="#333" stroke-width="1.5"/>
        <text x="80" y="218" font-size="11" text-anchor="middle">1 Node</text>
        <text x="200" y="218" font-size="11" text-anchor="middle">2 Nodes</text>
        <text x="340" y="218" font-size="11" text-anchor="middle">4 Nodes</text>
        <text x="470" y="218" font-size="11" text-anchor="middle">5 Nodes</text>
        {fig8_lines}
        <rect x="65" y="135" width="11" height="11" fill="#16a34a"/><text x="82" y="145" font-size="10.5">Our Hybrid (Shadow Master + Incremental Ckpt)</text>
        <rect x="65" y="152" width="11" height="11" fill="#e11d48"/><text x="82" y="162" font-size="10.5">Pure Checkpointing (Global Rollback)</text>
        <rect x="65" y="169" width="11" height="11" fill="#2563eb"/><text x="82" y="179" font-size="10.5">Full Replication (50% Redundant Work)</text>
      </svg>
    </div>

    <div class="card">
      <h3>Fig. 9 (Reproduced, p. 11): Percentage of Time Spent Breakdown (5 Nodes, 3 Crashes)</h3>
      <p style="font-size:13px;color:#475569;">Breakdown into Useful Work, Rollback Regression, Communicator Shrink/Restore, Checkpoint Creation, and Log Removal.</p>
      <svg width="100%" viewBox="0 0 540 245">
        <line x1="50" y1="200" x2="510" y2="200" stroke="#333" stroke-width="1.5"/>
        <line x1="50" y1="30" x2="50" y2="200" stroke="#333" stroke-width="1.5"/>
        {fig9_bars}
        <rect x="60" y="10" width="10" height="10" fill="#d946ef"/><text x="74" y="19" font-size="10">Useful Work</text>
        <rect x="155" y="10" width="10" height="10" fill="#3b82f6"/><text x="169" y="19" font-size="10">Rollback</text>
        <rect x="235" y="10" width="10" height="10" fill="#0ea5e9"/><text x="249" y="19" font-size="10">Restore/Shrink</text>
        <rect x="340" y="10" width="10" height="10" fill="#eab308"/><text x="354" y="19" font-size="10">Ckpt Create</text>
        <rect x="435" y="10" width="10" height="10" fill="#84cc16"/><text x="449" y="19" font-size="10">Log Clean</text>
      </svg>
    </div>
  </div>

  <div class="card">
    <h2>Table 1 (Reproduced, p. 10): Optimal Checkpointing Intervals via Young-Daly Formula (&tau; = &radic;(2&mu;C))</h2>
    <table>
      <tr><th>Teammate Laptop</th><th>Cluster Scale</th><th>Weibull(0.7) MTBF (&mu;)</th><th>Measured Ckpt Cost (C)</th><th>Optimal Young-Daly Interval (&tau;<sub>opt</sub>)</th></tr>
      {table1_tr}
    </table>
  </div>
</body>
</html>"""
    OUT_HTML.write_text(html, encoding="utf-8")
    print(f"Generated Paper [1] Figures report -> {OUT_HTML}")


if __name__ == "__main__":
    generate_html()
