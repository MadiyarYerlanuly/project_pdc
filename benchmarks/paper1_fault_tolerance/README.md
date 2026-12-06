# Paper [1] Fault-Tolerance & Replication Benchmark Suite

This benchmark suite collects multi-laptop experimental data (`Atabek`, `Imangali`, `Karzhaubay`, `Madiyar`, `Yerkebulan`) to reproduce the tables and figures from **Reference [1]** (*Sarthak Joshi & Sathish Vadhiyar, "FTHP-MPI: Towards Providing Replication-based Fault Tolerance in a Fault-Intolerant Native MPI Library", Indian Institute of Science, 2025, arXiv:2504.09989*):

1. **Table 1 (Page 10) — Optimal Checkpointing Interval via the Young-Daly Formula ($\tau_{\text{opt}} = \sqrt{2 \cdot \mu \cdot C}$):**
   Measures real checkpoint creation time ($C$) across `1, 2, 4, 5` nodes under **Weibull($\text{shape}=0.7$)** failure distributions.
2. **Fig. 8 (Page 11) — Application Efficiency Under Node Failures (`Pure Checkpointing` vs `Full Replication` vs `Our Hybrid Partial Replication`):**
   * **Pure Checkpointing:** Efficiency drops rapidly as failure frequency increases due to global rollback delays.
   * **Full Replication ($N = M$):** Capped at `50%` efficiency due to redundant replica computation.
   * **Our Hybrid (`Mini-Spark` / FTHP-MPI Section 3.2):** Replicates only the Coordinator (`Shadow Master`) and uses non-blocking `500 ms` incremental checkpoints + background **Communicator Shrinking (Section 6.2)** to maintain **`>85%` efficiency** (validating **Hypothesis H2**).
3. **Fig. 9 (Page 11) — Percentage of Time Spent Breakdown:**
   Stacked bar breakdown into `Useful Work (%)`, `Checkpoint Creation (%)`, `Restore / Communicator Shrinking (%)`, `Rollback Regression (%)`, and `Log Removal (%)`.

---

## Run the Benchmark

From Terminal on **macOS/Linux** or **WSL Ubuntu on Windows**:

```sh
python3 benchmarks/paper1_fault_tolerance/run_paper1_benchmark.py --label YourName --local-only
```
*(Omit `--local-only` to also append results to `shared_results_paper1.csv` on GitHub.)*

## Regenerate Figures (`Table 1`, `Fig. 8`, `Fig. 9`)

```sh
python3 benchmarks/paper1_fault_tolerance/plot_paper1_figures.py
```
Outputs [`Paper1_Reproduced_Figures.html`](Paper1_Reproduced_Figures.html) from [`shared_results_paper1.csv`](shared_results_paper1.csv).
