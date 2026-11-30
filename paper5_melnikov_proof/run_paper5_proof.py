import os
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent

def run_c(src_name, extra_flags=None):
    flags = extra_flags or []
    out_name = src_name.replace(".c", "_bin")
    if os.name == "nt" and shutil.which("wsl"):
        drive = HERE.drive[0].lower()
        rel = HERE.as_posix().split(":", 1)[1]
        wsl_dir = f"/mnt/{drive}{rel}"
        flag_str = " ".join(flags)
        cmd = f"cd '{wsl_dir}' && gcc -O3 {flag_str} {src_name} -o {out_name} && ./{out_name} && rm -f {out_name}"
        subprocess.run(["wsl", "bash", "-c", cmd], check=True)
    elif shutil.which("gcc"):
        exe = HERE / (out_name + (".exe" if os.name == "nt" else ""))
        subprocess.run(["gcc", "-O3"] + flags + [str(HERE / src_name), "-o", str(exe)], check=True)
        subprocess.run([str(exe)], check=True)
        if exe.exists():
            exe.unlink()
    else:
        raise RuntimeError("No gcc or wsl found.")

def main():
    print("\n>>> RUNNING FILE 1: NAIVE BASELINE (naive_div_every_step.c) <<<")
    run_c("naive_div_every_step.c")

    print("\n>>> RUNNING FILE 2: PAPER [5] IMPLEMENTATION (paper5_macro_period_decoder.c) <<<")
    run_c("paper5_macro_period_decoder.c")

    print("\n>>> RUNNING FILE 3: HEAD-TO-HEAD COMPARISON & SMT SATURATION PROOF (compare_naive_vs_paper5.c) <<<")
    run_c("compare_naive_vs_paper5.c", extra_flags=["-fopenmp", "-mavx2"])

if __name__ == "__main__":
    main()
