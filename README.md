# Distributed Computing Engine: A Resilient Mini-Framework for Cryptographic Forensics

**Course:** Parallel & Distributed Computing (Instructor: Dr. Mohammed Alaa Ala'anzy)  
**Architecture:** Mini-Spark Resilient Distributed Engine (Master/Shadow-Master Runtime + OpenMP SIMD + Universal OpenCL GPU Offloading + Bento Web Control Center)

---

## Team Members

| Student Name | Student ID | Primary Subsystem Role |
| :--- | :---: | :--- |
| **Atabek Bakhytzhanov** | `240107104` | Multi-Laptop CPU Benchmark Suite & OpenMP Scaling |
| **Begzhan Imangali** | `240107042` | Asynchronous Network Protocol & Distributed Node Telemetry |
| **Karzhaubay Bakdaulet** | `240107105` | Dynamic Scheduler & Heterogeneous Load Balancing |
| **Yerkebulan Kenzhegali** | `240107051` | Fault-Tolerance Daemon, Heartbeats & Checkpoint Recovery |
| **Madiyar Yerlanuly** | `240107040` | Core C/OpenCL Compute Engine, Cluster Runtime & Web Control Center |

---

## Documentation & Official Deliverables

* **Technical Architecture & API Wiki (English):** [docs/PROJECT_WIKI.md](./docs/PROJECT_WIKI.md)
* **Approved Project Proposal (PDF):** [docs/reports/Project_Proposal_Framework.pdf](./docs/reports/Project_Proposal_Framework.pdf)
* **Week 10 Progress Report (PDF):** [docs/reports/Progress_Report_W10.pdf](./docs/reports/Progress_Report_W10.pdf) | [Markdown](./src_w10/PROGRESS_REPORT_W10.md)
* **Cited Research Literature (2025–2026 PDFs):** [docs/references/](./docs/references/)
* **Reproduced Paper Figures & Multi-Laptop Benchmarks:** [benchmarks/README.md](./benchmarks/README.md)
* **Internal Team Architecture Guide (Russian):** [docs/PROJECT_TEAM_GUIDE.md](./docs/PROJECT_TEAM_GUIDE.md)

---

## Project Overview

**Mini-Spark** is a fault-tolerant distributed execution framework designed for heterogeneous laptop clusters over standard WLAN/LAN. We evaluate the framework using a compute-bound digital forensics workload: **Distributed FIPS 180-4 SHA-256 Password Recovery**.

### Core Engineering Pillars
1. **Zero-Memory Base-36 Keyspace Partitioning & Macro-Period Decoding:** Instead of transmitting large dictionary files over Wi-Fi, the Master slices the mathematical keyspace ($36^L$) into compact numerical ranges (`TaskChunk`). Workers initialize block boundaries via localized state decoding (`65,536` macro-periods, Ref [5]) and step candidates in L1 cache with zero integer divisions in the hot loop.
2. **Universal OpenCL GPU Offloading & Anti-Choke CPU Guard (Hypothesis H1):** Offloads SHA-256 hashing onto any integrated or discrete GPU (`Intel Iris Xe`, `Apple Silicon M-series`, `AMD`, `NVIDIA`) via OpenCL while keeping host CPU load around `~2%`. When executing in CPU mode (`OpenMP + SIMD` / native C `pthreads`), the engine reserves 2 logical threads so network heartbeats and OS scheduling never stall.
3. **Fault Tolerance & Shadow Master Replication (Hypothesis H2):** Workers stream `500 ms` heartbeats carrying incremental checkpoint cursors. If a node disconnects or crashes, the Master detects the timeout within `1 s`, rolls the interrupted chunk back to its last verified checkpoint, and re-queues only the remaining range with priority. The first connected worker acts as a synchronized **Shadow Master** standby.
4. **Rate-Aware Dynamic Load Balancing (Hypothesis H3):** Pull-based overdecomposed chunk scheduling adapts automatically across laptops of vastly different CPU/GPU speeds, maintaining `>90%` cluster efficiency.

---

## Repository Structure

```text
project_pdc/
├── README.md                              # Project overview, architecture, benchmarks & run guide
├── cluster/                               # Real Distributed Runtime (Python 3 stdlib + Native C Engine)
│   ├── master.py                          # Coordinator, task queue, heartbeat monitor, recovery & HTTP server
│   ├── worker.py                          # Worker agent (OpenCL GPU / Native C pthreads / Python fallback)
│   └── engine/ms_cpu_engine.c             # Native multi-threaded C SHA-256 engine with Anti-Choke guard
├── frontend/                              # Web Cluster Control Center (Responsive Bento UI, zero-CDN)
│   ├── index.html                         # Control dashboard (Live cluster mode + offline Demo Simulator)
│   ├── css/styles.css                     # Clean C.R.A.P. Bento layout & responsive visual hierarchy
│   └── js/                                # API client, live telemetry charts, simulator & Base-36 mapper
├── src_w6_w7/                             # Milestone W6–W7: Core Data Contracts & Serial NIST SHA-256
│   ├── include/                           # framework_types.h (TaskChunk, HeartbeatPacket) & sha256.h
│   └── src/                               # sha256_serial.c & single-core baseline (main_w6_w7.c)
├── src_w8_w9/                             # Milestone W8–W9: OpenMP+SIMD, OpenCL GPU & Dynamic Balancer
│   ├── kernels/sha256_kernel.cl           # Hardware-agnostic OpenCL SHA-256 GPU kernel
│   ├── src/main_w8_w9.c                   # OpenMP+SIMD worker with Anti-Choke & pull-based scheduler
│   └── run_opencl_gpu_bench.py            # Standalone OpenCL GPU benchmark runner
├── src_w10/                               # Milestone W10: Strong & Weak Scaling Evaluation Suite
│   ├── src/main_w10_scaling.c             # Automated Strong (1..8 threads) & Weak (1..4 nodes) benchmark
│   ├── results_w10_scaling.csv            # Measured W10 scaling dataset
│   └── PROGRESS_REPORT_W10.md             # Full Week 10 experimental report
├── benchmarks/                            # 5-Laptop Experimental & Paper Reproduction Suites
│   ├── local_cpu/                         # Multi-laptop OpenMP CPU scaling suite & shared_results.csv
│   ├── paper1_fault_tolerance/            # Ref [1] FTHP-MPI: Young-Daly Table 1, Fig. 8 & Fig. 9 + HTML plots
│   ├── paper4_adaptive_runtime/           # Ref [4] Cloud-Native HPC: ODF, Rate-Aware LB & Spot Modes + HTML plots
│   └── paper5_melnikov_simd/              # Ref [5] Melnikov 2026: Macro-Period Decoder vs Naive Division C proof
└── docs/                                  # Documentation, Official PDF Reports & Cited Papers
    ├── PROJECT_WIKI.md                    # Full Technical Specification & REST API Contract
    ├── PROJECT_TEAM_GUIDE.md              # Internal Team Guide (Russian)
    ├── reports/                           # Project_Proposal_Framework.pdf & Progress_Report_W10.pdf
    └── references/                        # 5 Open-Access Research Papers (2025–2026) cited in Proposal
```

---

## Quick Start: Live Distributed Cluster & Web Control Center

Requires **Python 3.8+ standard library only** (zero `pip` dependencies; works offline on a local Wi-Fi hotspot).

### 1. Start the Master Node & Web Dashboard
```bash
python cluster/master.py
```
Open **`http://localhost:8000`** in any browser (or open `frontend/index.html` directly to launch the built-in interactive **Demo Simulator** without starting a backend).

### 2. Connect Worker Laptops (Same Wi-Fi / Hotspot)
On the Master laptop and on each teammate's laptop:
```bash
python cluster/worker.py --master <MASTER_IP>:8000 --name Laptop-1
```
Each worker automatically probes hardware in priority order: **OpenCL GPU** (`sha256_kernel.cl`) $\rightarrow$ **Native C Engine** (`ms_cpu_engine.c`, auto-compiled via `gcc`/`clang`) $\rightarrow$ **Python multiprocessing fallback**.

---

## Experimental Results Summary

### 1. Strong Scaling & Hardware Acceleration (Hypothesis H1)

| Execution Mode | Hardware / Threads | Throughput (MH/s) | Speedup vs 1-Core | Parallel Eff. | Host CPU Load |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **W6–W7 Serial Baseline** | 1 CPU Thread | `2.38 MH/s` | `1.00x` | `100.00%` | 12.5% |
| **W8 OpenMP + SIMD** | 2 CPU Threads | `4.56 MH/s` | `1.91x` | `95.54%` | 25.0% |
| **W8 OpenMP + SIMD** | 4 CPU Threads | `7.69 MH/s` | `3.22x` | `80.60%` | 50.0% |
| **W8 OpenMP + SIMD (Anti-Choke)** | 6 CPU Threads (2 reserved) | `9.38 MH/s` | `3.94x` | `65.61%` | 75.0% |
| **W8 OpenMP + SIMD (Full CPU)** | 8 CPU Threads | `10.62 MH/s` | `4.46x` | `55.69%` | 100.0% |
| **W8 OpenCL GPU Offload** | **Intel(R) Iris(R) Xe (80 CUs)** | **`197.48 MH/s`** | **`85.10x`** | **GPU Offload** | **~2.0%** |

### 2. Multi-Laptop Literature Validation (`benchmarks/`)
* **Hypothesis H2 — Fault Tolerance ([`benchmarks/paper1_fault_tolerance/`](./benchmarks/paper1_fault_tolerance/)):** Validated across 5 laptops against *FTHP-MPI (Ref [1])* using Weibull($0.7$) failure injection and Young-Daly optimal checkpointing ($\tau_{\text{opt}} = \sqrt{2\mu C}$). Hybrid Shadow-Master + incremental cursor checkpointing sustains **`>85%` application efficiency** under multi-node crashes vs. `50%` cap in full dual replication.
* **Hypothesis H3 — Dynamic Load Balancing ([`benchmarks/paper4_adaptive_runtime/`](./benchmarks/paper4_adaptive_runtime/)):** Validated against *Adaptive Cloud-Native HPC Runtime (Ref [4])*. Overdecomposition (`ODF = 16..64`) masks TCP dispatch latency, while rate-aware chunk scheduling achieves **`96.06%` weak/heterogeneous efficiency** across mixed CPU/GPU nodes.
* **Algorithmic Proof ([`benchmarks/paper5_melnikov_simd/`](./benchmarks/paper5_melnikov_simd/)):** Demonstrates a **99.9985% reduction** in integer division instructions via `65,536` macro-period state decoding (*Melnikov, Ref [5]*).

---

## Reproducing Course Milestones & Benchmarks

```bash
# 1. Milestone W6–W7: Serial SHA-256 Baseline & NIST FIPS 180-4 Self-Test
gcc -O3 src_w6_w7/src/main_w6_w7.c src_w6_w7/src/sha256_serial.c -o build_w6_w7 && ./build_w6_w7

# 2. Milestone W8–W9: OpenMP+SIMD Engine & Dynamic Scheduler
gcc -O3 -fopenmp -mavx2 src_w8_w9/src/main_w8_w9.c src_w6_w7/src/sha256_serial.c -o build_w8_w9 && ./build_w8_w9

# 3. Milestone W8–W9: Universal OpenCL GPU Offload Benchmark
python src_w8_w9/run_opencl_gpu_bench.py

# 4. Milestone W10: Automated Strong & Weak Scaling Suite
gcc -O3 -fopenmp -mavx2 src_w10/src/main_w10_scaling.c src_w6_w7/src/sha256_serial.c -o build_w10 && ./build_w10

# 5. Literature & Multi-Laptop Benchmark Suites
python benchmarks/paper5_melnikov_simd/run_paper5_proof.py
python benchmarks/local_cpu/run_benchmark.py --local-only
python benchmarks/paper1_fault_tolerance/plot_paper1_figures.py
python benchmarks/paper4_adaptive_runtime/plot_paper4_figures.py
```

---

## Git Branching Workflow

The repository follows a structured three-tier branching model:
* **`main`** — Stable, verified release branch containing the unified cluster runtime, Bento web interface, milestone sources, and consolidated multi-laptop benchmark results.
* **`test`** — Integration and staging branch where subsystem updates and cross-laptop test runs are verified prior to release into `main`.
* **`feature/*`** — Modular subsystem and experimental branches:
  * `feature/cluster-runtime` — Distributed Master/Worker coordination & native C engine
  * `feature/web-dashboard` — Bento Web Control Center UI & interactive fault-injection simulator
  * `feature/benchmark-local-cpu` — Portable multi-laptop OpenMP CPU scaling benchmark
  * `feature/benchmark-paper1-ft` — Ref [1] FTHP-MPI fault-tolerance & Young-Daly benchmark suite
  * `feature/benchmark-paper4-adaptive` — Ref [4] Overdecomposition & heterogeneous load-balancing suite
  * `feature/benchmark-paper5-simd` — Ref [5] Macro-period state decoder & SMT saturation proof
