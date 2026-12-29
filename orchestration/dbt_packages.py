"""
Install the dbt packages once, and only when the lock file changed.

    python -m orchestration.dbt_packages

Why this exists: on Monday 28 December 2026 a package download came back as
something other than a gzip file, six times in seventeen seconds. By then the
week's adverts had been read and paid for, the build could not start, and the
site showed the previous week for days over a package that had not changed.

So a run downloads nothing when transform/dbt_packages/ already holds what the
lock file asks for, and CI keeps that folder between runs. The mark is written
last: a download that breaks half way leaves none, and the next call starts over.
"""
from __future__ import annotations

import hashlib
import os
from pathlib import Path
import subprocess
import sys
import time

TRANSFORM_DIR = Path(__file__).resolve().parents[1] / "transform"
DBT = str(Path(sys.executable).parent / "dbt")
# dbt already retries five times within seconds, so these outlast a bad minute.
WAITS = (30, 120, 300)


def _wanted(transform: Path) -> str:
    """What packages.yml and its lock ask for. A package's own version file cannot
    tell: dbt_utils 1.3.3 calls itself 0.1.0 there."""
    return hashlib.sha256(b"".join(
        (transform / name).read_bytes() for name in ("packages.yml", "package-lock.yml")
    )).hexdigest()


def ensure_packages(transform: Path = TRANSFORM_DIR, waits: tuple[int, ...] = WAITS) -> bool:
    """True if it had to download them. Raises when every attempt failed."""
    mark = transform / "dbt_packages" / ".installed"
    # Read before installing: deps rewrites a lock that is behind packages.yml, and
    # a mark of the rewritten one would never match the files in the repository.
    wanted = _wanted(transform)
    if mark.exists() and mark.read_text() == wanted:
        print("dbt packages: already installed.")
        return False
    mark.unlink(missing_ok=True)
    # DBT_PROFILES_DIR may point at a profile that is not there yet; deps needs none.
    env = {k: v for k, v in os.environ.items() if k != "DBT_PROFILES_DIR"}
    for wait in (*waits, None):
        done = subprocess.run([DBT, "deps", "--project-dir", str(transform)], env=env, check=False)
        if done.returncode == 0:
            mark.write_text(wanted)
            return True
        if wait is not None:
            print(f"dbt packages: download failed, trying again in {wait} s.", flush=True)
            time.sleep(wait)
    raise RuntimeError("dbt packages could not be downloaded")


if __name__ == "__main__":
    ensure_packages()
