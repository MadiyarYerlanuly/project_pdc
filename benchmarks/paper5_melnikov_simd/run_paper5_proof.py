import os
import platform
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent

def probe_compiler_flags(cc):
    """Detects whether the local compiler supports -fopenmp and -mavx2 (works on Intel, AMD, and Apple Silicon Mac)."""
    flags = []
    machine = platform.machine().lower()
    if machine in ("x86_64", "amd64", "i386", "i686"):
        flags.append("-mavx2")

    # Test if compiler supports -fopenmp natively
    test_cmd = [cc, "-fopenmp", "-x", "c", "-", "-o", os.devnull]
    try:
        r = subprocess.run(test_cmd, input="int main(){return 0;}", text=True, capture_output=True)
        if r.returncode == 0:
            flags.append("-fopenmp")
        elif os.name != "nt":
            flags.append("-pthread")
    except Exception:
        if os.name != "nt":
            flags.append("-pthread")
    return flags

def run_c(src_name, multithreaded=False):
    out_name = src_name.replace(".c", "_bin")

    # 1. Native gcc / clang available (Linux Ubuntu, macOS, or Windows with MinGW/w64devkit)
    cc = next((c for c in ("gcc", "clang", "cc") if shutil.which(c)), None)
    if cc and (os.name != "nt" or not shutil.which("wsl")):
        flags = probe_compiler_flags(cc) if multithreaded else []
        exe = HERE / (out_name + (".exe" if os.name == "nt" else ""))
        subprocess.run([cc, "-O3"] + flags + [str(HERE / src_name), "-o", str(exe)], check=True)
        try:
            subprocess.run([str(exe)], check=True)
        finally:
            if exe.exists():
                exe.unlink()
        return

    # 2. Windows with WSL Ubuntu
    if os.name == "nt" and shutil.which("wsl"):
        drive = HERE.drive[0].lower()
        rel = HERE.as_posix().split(":", 1)[1]
        wsl_dir = f"/mnt/{drive}{rel}"
        flag_str = "-fopenmp -mavx2" if multithreaded else ""
        cmd = f"cd '{wsl_dir}' && gcc -O3 {flag_str} {src_name} -o {out_name} && ./{out_name} && rm -f {out_name}"
        subprocess.run(["wsl", "bash", "-c", cmd], check=True)
        return

    raise RuntimeError("No C compiler (gcc/clang) or WSL found on this laptop.")

def main():
    print("\n>>> RUNNING FILE 1: NAIVE BASELINE (naive_div_every_step.c) <<<")
    run_c("naive_div_every_step.c", multithreaded=False)

    print("\n>>> RUNNING FILE 2: PAPER [5] IMPLEMENTATION (paper5_macro_period_decoder.c) <<<")
    run_c("paper5_macro_period_decoder.c", multithreaded=False)

    print("\n>>> RUNNING FILE 3: HEAD-TO-HEAD COMPARISON & SMT SATURATION PROOF (compare_naive_vs_paper5.c) <<<")
    run_c("compare_naive_vs_paper5.c", multithreaded=True)

if __name__ == "__main__":
    main()
