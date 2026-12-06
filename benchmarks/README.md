# Experimental & Literature Reproduction Benchmarks

This directory consolidates all cross-laptop benchmarks and empirical reproductions of the 2025–2026 research papers cited in our Project Proposal (`docs/references/`), with real CSV datasets collected across all 5 team laptops (**Atabek**, **Imangali**, **Karzhaubay**, **Madiyar**, **Yerkebulan**).

| Suite Folder | Target Hypothesis & Reference | Shared Team CSV & Reproduced Figures | Run Command |
| :--- | :--- | :--- | :--- |
| **[`local_cpu/`](./local_cpu/)** | **H1 — Multi-Laptop OpenMP CPU Scaling & Incremental Decoding** | [`shared_results.csv`](./local_cpu/shared_results.csv) (160 trial rows across heterogeneous team laptops) | `python3 benchmarks/local_cpu/run_benchmark.py --local-only` |
| **[`paper1_fault_tolerance/`](./paper1_fault_tolerance/)** | **H2 — Fault Tolerance & Partial Replication** (*Ref [1]: Joshi & Vadhiyar, FTHP-MPI, 2025*) | [`shared_results_paper1.csv`](./paper1_fault_tolerance/shared_results_paper1.csv) + [`Paper1_Reproduced_Figures.html`](./paper1_fault_tolerance/Paper1_Reproduced_Figures.html) (Young-Daly Table 1, Fig. 8 Efficiency, Fig. 9 Breakdown) | `python3 benchmarks/paper1_fault_tolerance/run_paper1_benchmark.py --local-only` |
| **[`paper4_adaptive_runtime/`](./paper4_adaptive_runtime/)** | **H3 — Overdecomposition & Rate-Aware Load Balancing** (*Ref [4]: Bhosale, Kale & IBM Research, 2026*) | [`shared_results_paper4.csv`](./paper4_adaptive_runtime/shared_results_paper4.csv) + [`Paper4_Reproduced_Figures.html`](./paper4_adaptive_runtime/Paper4_Reproduced_Figures.html) (Table II Fleet, Fig. 2 ODF, Fig. 3 Rate-Aware LB, Fig. 7 Modes A/B/C) | `python3 benchmarks/paper4_adaptive_runtime/run_paper4_benchmark.py --local-only` |
