# 📊 Paper [4] Adaptive Runtime Benchmark Suite (`benchmark/paper4-adaptive-runtime`)

This benchmark collects multi-laptop experimental data to reproduce the tables and figures from **Reference [4]** (*Aditya Bhosale, Advait Tahilyani, Laxmikant Kale, Sara Kokkila-Schumacher, "Towards an Adaptive Runtime System for Cloud-Native HPC", UIUC & IBM Research, March 2026, arXiv:2603.14630*):

1. **Mechanism 1 (`Fig. 1` & `Fig. 2`, Section II-A & III-A) — Overdecomposition (`ODF = 1, 4, 16, 64`):**
   Measures how slicing the keyspace into `ODF = 4, 16, 64` migratable chunks per worker hides TCP/IP dispatch latency behind computation compared to `ODF = 1` (No Overdecomposition).
2. **Mechanism 2 (`Table II` & `Fig. 3`, Section III-B) — Rate-Aware Dynamic Load Balancing across Heterogeneous CPUs & GPUs:**
   Measures each teammate laptop's real CPU and OpenCL GPU throughput and compares **No Load Balancing** (red curve) vs. **Rate-Aware Dynamic Load Balancing** (green curve).
3. **Mechanism 3 (`Fig. 4`, `Fig. 7` & `Fig. 8`, Section IV) — Spot/Node Interruption Handling Modes (`Mode A`, `Mode B`, `Mode C`):**
   Measures the 4 stacked overhead components (`Checkpoint`, `Restore`, `Load Balance`, `Restart`) across:
   * **`Mode A: Filesystem`** (writing & syncing checkpoint buffers to disk)
   * **`Mode B: In-Memory Without Rebalance`** (in-memory RAM checkpointing without capacity rebalancing)
   * **`Mode C: In-Memory With Rebalance`** (in-memory RAM checkpointing + dynamic chunk rebalancing across surviving nodes)
   plus end-to-end execution time across **`0, 1, 2, 4` node interruptions** (`Fig. 8`).

---

## 🚀 How Every Teammate Should Run It (Same Setup as `local_benchmark`)

From Terminal on **macOS** or the **Ubuntu shell in WSL on Windows**:

```sh
git clone --branch benchmark/paper4-adaptive-runtime https://github.com/MadiyarYerlanuly/project_pdc.git
cd project_pdc
python3 paper4_benchmark/run_paper4_benchmark.py --label YourName
```

*(If you already cloned the repository, just switch branches and run:)*
```sh
git fetch origin
git checkout benchmark/paper4-adaptive-runtime
git pull origin benchmark/paper4-adaptive-runtime
python3 paper4_benchmark/run_paper4_benchmark.py --label YourName
```

Wait for:
`Published ... trial rows to paper4_benchmark/shared_results_paper4.csv on benchmark/paper4-adaptive-runtime`.

---

## 📈 Generate the Paper [4] Figures (`Fig. 2`, `Fig. 3`, `Fig. 7`, `Fig. 8`, `Table II`)

At any time, generate the visual HTML/SVG charts from `shared_results_paper4.csv`:
```sh
python3 paper4_benchmark/plot_paper4_figures.py
```
This creates `paper4_benchmark/Paper4_Reproduced_Figures.html`.
