# 🔬 Live Defense Proof: Paper [5] (Melnikov, 2026) vs. Naive Approach

This directory contains standalone, side-by-side C implementations designed for live demonstration during the project defense to show how **Reference [5]** (*Serge Melnikov, "Parallelizing the Factorial Space: Multi-Core OpenMP Scaling and Scalable SIMD Acceleration... via Dual-Lane AVX2 Execution", Sept 2026*) is implemented under the hood of our engine.

---

## 📂 Files in This Folder

1. **`naive_div_every_step.c` — The Naive Approach (Without Paper [5]):**
   * Calls `index_to_password(idx)` on **every single step** of the loop, executing 5 integer division operations (`/ 36` and `% 36`) per password (`25,000,000` divisions for `5,000,000` candidates).
2. **`paper5_macro_period_decoder.c` — The Paper [5] Implementation (Section 5, p. 4):**
   * **Macro-Period Slicing (`MACRO_PERIOD = 65,536`):** Slices the search space into independent blocks of `65,536` candidates.
   * **Localized Mathematical State Decoder (`StructuralInitState`):** Calls `localized_state_decoder()` **strictly once** at the beginning of each `65,536` block (only `385` divisions total instead of `25,000,000` — **99.9985% reduction in CPU division instructions!**).
   * **In-Place Odometer Stepping on Thread-Local L1 Stack:** Inside the hot loop, characters are stepped in-place in L1 cache in 1 clock cycle with **zero divisions** and **zero false sharing**.
3. **`compare_naive_vs_paper5.c` — Head-to-Head Benchmark & SMT Saturation Proof:**
   * Runs both methods side-by-side on `10,000,000` candidates and prints a comparison table.
   * Runs the multi-core OpenMP scaling test across `1, 2, 4, 6 (Anti-Choke), 8 (100% SMT)` threads to prove Paper [5]'s conclusion that virtual Hyper-Threading cores saturate execution ports and justify our **Anti-Choke** design.

---

## 🚀 How to Run Live at the Defense

### Option A: Run All 3 Proofs with One Command (Windows / Mac / Linux)
```bash
python paper5_melnikov_proof/run_paper5_proof.py
```

### Option B: Compile & Run Individual C Files Directly (GCC / WSL)
```bash
cd paper5_melnikov_proof

# 1. Run Naive Method:
gcc -O3 naive_div_every_step.c -o naive && ./naive

# 2. Run Paper [5] Method:
gcc -O3 paper5_macro_period_decoder.c -o paper5 && ./paper5

# 3. Run Head-to-Head Comparison Table:
gcc -O3 -fopenmp -mavx2 compare_naive_vs_paper5.c -o compare && ./compare
```
