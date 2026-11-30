# Local CPU benchmark

Compare base-36 candidate generation by decoding each index versus initializing
each block once and incrementing the candidate in place. The latter is inspired
by the state-initialization idea discussed in Ref5; it is not a reproduction of
the paper's permutation algorithm, SIMD implementation, or experimental results.
The 65,536-candidate block size is a project choice.

The script also compares the two approaches while computing the repository's
complete SHA-256 digest and checking all 32 bytes against a fixed target. It
then measures incremental SHA-256 with multiple local OpenMP threads if OpenMP
is available. Each run evaluates a fixed range completely, even if a match is
found. These are **local CPU benchmarks**, not MPI, GPU, cluster, fault-tolerance,
or real-world password-cracking results.

## Get the benchmark

From Terminal on macOS or the Ubuntu shell in WSL on Windows:

```sh
git clone --branch benchmark/local-cpu https://github.com/MadiyarYerlanuly/project_pdc.git
cd project_pdc
python3 local_benchmark/run_benchmark.py --label laptop1
```

If you already have the repository, fetch the branch and switch to it only
after saving any local work: `git fetch origin` and
`git switch --track origin/benchmark/local-cpu`. The program compiles into a
temporary directory and places a uniquely named CSV in `benchmark_results/`
under your current working directory. Share that CSV with the teammate collecting
results. Do not commit it unless the team wants to publish that machine data.

## Requirements

- Python 3.8 or later and a working C compiler. No Python packages are needed.
- **macOS:** Install Xcode Command Line Tools (`xcode-select --install`). The
  default Apple compiler can run the serial benchmark. For OpenMP, install
  Homebrew and run `brew install libomp`; the script looks up the Homebrew
  libomp include and library paths. Alternatively set `CC` to an OpenMP-capable
  compiler. No AVX2 compiler flag is used, so Apple Silicon is supported.
- **Windows:** The supported setup is WSL with Ubuntu. In PowerShell install WSL
  with `wsl --install`, restart if requested, then in Ubuntu run
  `sudo apt update && sudo apt install build-essential python3 git`. Run the
  commands above in the Ubuntu shell. This measures the WSL environment. Native
  Windows/MSVC is not tested or claimed as a supported setup.
- **Linux:** Install Python 3, GCC or Clang, and an OpenMP runtime if you want
  multithreaded results.

If OpenMP compilation fails, the script reports **serial only** and still runs
the single-thread comparison. Install/configure OpenMP to collect scaling data.
Set `CC` to choose a compiler, for example `CC=gcc-14 python3 local_benchmark/run_benchmark.py`.

## Measurement and options

The defaults use five timed trials per case, 10 million candidates for
generation, and one million candidates for SHA-256. Each case runs a warm-up
first. Timing uses Python's monotonic performance clock around the child process,
so startup and setup are included. Use sufficiently large counts that startup
is a small part of each timing. Every trial's timing, rate, checksum, matched
target count, platform, compiler and command are in the CSV. The console reports
the median and range, single-thread method speedup, and thread scaling relative
to the same laptop's one-thread incremental SHA-256 result.

Examples:

```sh
python3 local_benchmark/run_benchmark.py --label mac1 --repeats 10
python3 local_benchmark/run_benchmark.py --threads 1,2,4,8 --hash-count 2000000
python3 local_benchmark/run_benchmark.py --threads 1 --output-dir my_results
```

Explicit thread counts require OpenMP. Automatic thread selection uses 1, 2 and
4, limited by the reported logical CPU count. Threads are not pinned: do not
label them as physical cores or SMT threads without separate affinity evidence.
The fixed range must fit the five-character keyspace (`36^5 = 60,466,176`).
Before timing, the program validates SHA-256 against the `abc` test vector and
checks candidate generation around carry and block boundaries. After timing, it
compares checksums and match counts across cases. A matching aggregate checksum
is a useful check but is not proof that every candidate matches.

Plug in laptops, record each CPU model and power mode, close unnecessary work,
use the same arguments and code version, and compare medians and ranges. The
reported efficiency is speedup divided by requested thread count, not a measure
of network responsiveness. Do not infer heartbeat reliability or processor
saturation from these local runs.
