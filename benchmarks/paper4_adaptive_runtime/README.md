# Paper [4] Adaptive Runtime Benchmark Suite

This benchmark suite collects multi-laptop experimental data (`Atabek`, `Imangali`, `Karzhaubay`, `Madiyar`, `Yerkebulan`) to reproduce the tables and figures from **Reference [4]** (*Aditya Bhosale, Advait Tahilyani, Laxmikant Kale, Sara Kokkila-Schumacher, "Towards an Adaptive Runtime System for Cloud-Native HPC", UIUC & IBM Research, March 2026, arXiv:2603.14630*):

1. **Mechanism 1 (`Fig. 1` & `Fig. 2`, Section II-A & III-A) — Overdecomposition (`ODF = 1, 4, 16, 64`):**
   Measures how slicing the keyspace into `ODF = 4, 16, 64` migratable chunks per worker hides TCP/IP dispatch latency behind computation compared to `ODF = 1` (No Overdecomposition).
2. **Mechanism 2 (`Table II` & `Fig. 3`, Section III-B) — Rate-Aware Dynamic Load Balancing across Heterogeneous CPUs & GPUs:**
   Measures each teammate laptop's real CPU and OpenCL GPU throughput and compares **No Load Balancing** vs. **Rate-Aware Dynamic Load Balancing** (validating **Hypothesis H3**).
3. **Mechanism 3 (`Fig. 4`, `Fig. 7` & `Fig. 8`, Section IV) — Spot/Node Interruption Handling Modes (`Mode A`, `Mode B`, `Mode C`):**
   Measures the 4 stacked overhead components (`Checkpoint`, `Restore`, `Load Balance`, `Restart`) across:
   * **`Mode A: Filesystem`** (writing & syncing checkpoint buffers to disk)
   * **`Mode B: In-Memory Without Rebalance`** (in-memory RAM checkpointing without capacity rebalancing)
   * **`Mode C: In-Memory With Rebalance`** (in-memory RAM checkpointing + dynamic chunk rebalancing across surviving nodes)

---

## Run the Benchmark

From Terminal on **macOS/Linux** or **WSL Ubuntu on Windows**:

```sh
python3 benchmarks/paper4_adaptive_runtime/run_paper4_benchmark.py --label YourName --local-only
```
*(Omit `--local-only` to also append results to `shared_results_paper4.csv` on GitHub.)*

## Regenerate Figures (`Fig. 2`, `Fig. 3`, `Fig. 7`, `Fig. 8`, `Table II`)

```sh
python3 benchmarks/paper4_adaptive_runtime/plot_paper4_figures.py
```
Outputs [`Paper4_Reproduced_Figures.html`](Paper4_Reproduced_Figures.html) from [`shared_results_paper4.csv`](shared_results_paper4.csv).
