"""Append a local benchmark CSV to the shared GitHub CSV using a temporary clone."""
import csv
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import time

REMOTE = "https://github.com/MadiyarYerlanuly/project_pdc.git"
BRANCH = "main"
SHARED_PATH = Path("benchmarks/local_cpu/shared_results.csv")
FIELDS = ["run_id", "run_utc", "source_revision", "source_dirty", "laptop_label",
          "workload", "method", "threads", "trial", "start", "candidates",
          "elapsed_seconds", "throughput_per_second", "checksum", "matches",
          "platform", "machine", "processor", "logical_cpus", "compiler", "openmp", "block_size"]


def git(args, *, cwd=None, check=True):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    result = subprocess.run(["git"] + list(map(str, args)), cwd=cwd, env=env,
                            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if check and result.returncode:
        raise RuntimeError("Git command failed: " + " ".join(map(str, args[:3])) +
                           "\n" + result.stderr.strip())
    return result


def source_details(root):
    revision = git(["rev-parse", "HEAD"], cwd=root, check=False)
    if revision.returncode:
        return "unknown", "unknown"
    state = git(["status", "--porcelain", "--", "benchmarks/local_cpu/benchmark.c",
                 "benchmarks/local_cpu/run_benchmark.py", "src_w6_w7/src/sha256_serial.c",
                 "src_w6_w7/include/sha256.h"], cwd=root)
    return revision.stdout.strip(), "yes" if state.stdout.strip() else "no"


def publish(csv_path, root, remote=REMOTE, branch=BRANCH, retries=5):
    csv_path = Path(csv_path)
    content = csv_path.read_bytes()
    with csv_path.open(newline="", encoding="utf-8") as stream:
        rows = list(csv.DictReader(stream))
    if not rows or any(not (r.get("laptop_label") or "").strip() for r in rows):
        raise RuntimeError("The local results must contain a nonempty --label in every row.")
    # Existing CSVs from the previous version have no run_id: hash the file so
    # resubmitting the same saved CSV is still idempotent.
    run_id = rows[0].get("run_id") or hashlib.sha256(content).hexdigest()
    if any(r.get("run_id") and r["run_id"] != run_id for r in rows):
        raise RuntimeError("The local CSV contains more than one run_id.")
    additions = [{field: (run_id if field == "run_id" else row.get(field, ""))
                  for field in FIELDS} for row in rows]
    # Reuse the caller's Git identity, including repository-local settings.
    name = git(["config", "--get", "user.name"], cwd=root, check=False).stdout.strip()
    email = git(["config", "--get", "user.email"], cwd=root, check=False).stdout.strip()
    if not name or not email:
        raise RuntimeError("Configure Git user.name and user.email before publishing; see README.")
    with tempfile.TemporaryDirectory(prefix="pdc-publish-") as temporary:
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
                    if reader.fieldnames != FIELDS:
                        raise RuntimeError("Shared CSV has an unexpected schema; no results were pushed.")
                    previous = list(reader)
                if any(row.get("run_id") == run_id for row in previous):
                    print(f"Run {run_id} is already in the shared file.")
                    return
            shared.parent.mkdir(parents=True, exist_ok=True)
            with shared.open("w", newline="", encoding="utf-8") as stream:
                writer = csv.DictWriter(stream, fieldnames=FIELDS)
                writer.writeheader()
                writer.writerows(previous)
                writer.writerows(additions)
            git(["add", str(SHARED_PATH)], cwd=checkout)
            git(["commit", "-q", "-m", "Append local benchmark results"], cwd=checkout)
            pushed = git(["push", "origin", f"HEAD:refs/heads/{branch}"], cwd=checkout, check=False)
            if pushed.returncode == 0:
                print(f"Published {len(additions)} trial rows to {SHARED_PATH} on {branch} (run {run_id}).")
                return
            # Retry against the new remote head; no force push and no reset of
            # the user's own checkout. Auth errors will fail after bounded retries.
            if attempt + 1 < retries:
                time.sleep(0.3 * (attempt + 1))
        raise RuntimeError("Could not push shared results after retries. " + pushed.stderr.strip())
