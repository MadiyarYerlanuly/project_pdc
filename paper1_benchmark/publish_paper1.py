"""Append local Paper [1] benchmark CSV rows to shared_results_paper1.csv on GitHub."""
import csv
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import time

REMOTE = "https://github.com/MadiyarYerlanuly/project_pdc.git"
BRANCH = "benchmark/paper1-fault-tolerance"
SHARED_PATH = Path("paper1_benchmark/shared_results_paper1.csv")

FIELDS = [
    "run_id", "run_utc", "source_revision", "laptop_label",
    "experiment", "figure_ref", "strategy", "nodes", "failures_injected",
    "weibull_mtbf_ms", "ckpt_create_c_ms", "young_daly_tau_ms", "trial",
    "useful_work_ms", "ckpt_overhead_ms", "restore_shrink_ms",
    "rollback_ms", "log_removal_ms", "total_time_ms",
    "useful_pct", "ckpt_pct", "restore_pct", "rollback_pct", "log_pct",
    "cluster_throughput_mhs", "application_efficiency_pct",
    "platform", "compiler", "openmp"
]


def git(args, *, cwd=None, check=True):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    result = subprocess.run(["git"] + list(map(str, args)), cwd=cwd, env=env,
                            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if check and result.returncode:
        raise RuntimeError("Git command failed: " + " ".join(map(str, args[:3])) +
                           "\n" + result.stderr.strip())
    return result


def source_revision(root):
    rev = git(["rev-parse", "HEAD"], cwd=root, check=False)
    return rev.stdout.strip() if rev.returncode == 0 else "unknown"


def publish(csv_path, root, remote=REMOTE, branch=BRANCH, retries=5):
    csv_path = Path(csv_path)
    content = csv_path.read_bytes()
    with csv_path.open(newline="", encoding="utf-8") as stream:
        rows = list(csv.DictReader(stream))
    if not rows or any(not (r.get("laptop_label") or "").strip() for r in rows):
        raise RuntimeError("The local results must contain a nonempty --label in every row.")

    run_id = rows[0].get("run_id") or hashlib.sha256(content).hexdigest()
    additions = [{field: (run_id if field == "run_id" else row.get(field, ""))
                  for field in FIELDS} for row in rows]

    name = git(["config", "--get", "user.name"], cwd=root, check=False).stdout.strip() or rows[0]["laptop_label"]
    email = git(["config", "--get", "user.email"], cwd=root, check=False).stdout.strip() or f"{rows[0]['laptop_label']}@users.noreply.github.com"

    with tempfile.TemporaryDirectory(prefix="pdc-paper1-pub-") as temporary:
        checkout = Path(temporary) / "repo"
        git(["clone", "--quiet", "--depth", "1", "--branch", branch, remote, checkout])
        git(["config", "user.name", name], cwd=checkout)
        git(["config", "user.email", email], cwd=checkout)

        for attempt in range(retries):
            if attempt:
                git(["fetch", "--quiet", "origin", branch], cwd=checkout)
                git(["reset", "--hard", "FETCH_HEAD"], cwd=checkout)
            shared = checkout / SHARED_PATH
            previous = []
            if shared.exists():
                with shared.open(newline="", encoding="utf-8") as stream:
                    reader = csv.DictReader(stream)
                    if reader.fieldnames == FIELDS:
                        previous = list(reader)
                if any(row.get("run_id") == run_id for row in previous):
                    print(f"Run {run_id} is already in {SHARED_PATH}.")
                    return
            shared.parent.mkdir(parents=True, exist_ok=True)
            with shared.open("w", newline="", encoding="utf-8") as stream:
                writer = csv.DictWriter(stream, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(previous)
                writer.writerows(additions)
            git(["add", str(SHARED_PATH)], cwd=checkout)
            git(["commit", "-q", "-m", f"Append Paper [1] fault-tolerance results ({rows[0]['laptop_label']})"], cwd=checkout)
            pushed = git(["push", "origin", f"HEAD:refs/heads/{branch}"], cwd=checkout, check=False)
            if pushed.returncode == 0:
                print(f"Published {len(additions)} trial rows to {SHARED_PATH} on {branch} (run {run_id}).")
                return
            if attempt + 1 < retries:
                time.sleep(0.4 * (attempt + 1))
        raise RuntimeError("Could not push shared results after retries:\n" + pushed.stderr.strip())
