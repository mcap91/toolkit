#!/usr/bin/env python3
"""Fail when git tracks a file that the repository policy forbids.

Reads the list of tracked files from `git ls-files -s` and checks it against a policy file
(JSON). Prints one line per violation and exits 1 when there is any; exits 0 when there is none.

Rules, all read from the policy except the first:

- symbolic links: never allowed, no setting turns this off
- `banned_extensions`: file name endings that must not be tracked
- `banned_paths`: path patterns that must not be tracked
- `allowed_paths`: path patterns exempt from `banned_extensions` (a named exception, e.g. fixtures)
- `max_file_bytes`: size limit for one tracked file
- `size_caps`: total size limit for all tracked files that match a pattern
- `banned_content`: regular expressions that must not occur in tracked text, with exempt patterns

A pattern is matched with `fnmatch` against the whole path, so `*` also crosses `/`.

Usage: check_tracked_files.py [--repo DIR] [--policy FILE]
"""

from __future__ import annotations

import argparse
import fnmatch
import json
import re
import subprocess
import sys
from pathlib import Path

SYMLINK_MODE = "120000"


def tracked_files(repo: Path) -> list[tuple[str, str]]:
    """Returns (mode, path) for every file in the index of `repo`."""
    out = subprocess.run(
        ["git", "-C", str(repo), "ls-files", "-s", "-z"], capture_output=True, check=True
    ).stdout
    files = []
    for entry in out.split(b"\0"):
        if not entry:
            continue
        meta, path = entry.split(b"\t", 1)
        files.append((meta.split()[0].decode(), path.decode("utf-8", "surrogateescape")))
    return files


def matches(path: str, patterns: list[str]) -> bool:
    return any(fnmatch.fnmatch(path, p) for p in patterns)


def check(repo: Path, policy: dict) -> list[str]:
    """Returns one message per violation, sorted by path."""
    banned_ext = tuple(e.lower() for e in policy.get("banned_extensions", []))
    banned_paths = policy.get("banned_paths", [])
    allowed_paths = policy.get("allowed_paths", [])
    max_file_bytes = policy.get("max_file_bytes")
    size_caps = policy.get("size_caps", [])
    content_rules = [
        (re.compile(rule["pattern"].encode()), rule["name"], rule.get("exempt_paths", []))
        for rule in policy.get("banned_content", [])
    ]
    cap_totals = [0] * len(size_caps)
    violations = []

    for mode, path in tracked_files(repo):
        if mode == SYMLINK_MODE:
            violations.append(f"{path}: symbolic link")
            continue
        if matches(path, banned_paths):
            violations.append(f"{path}: banned path")
        if path.lower().endswith(banned_ext) and banned_ext and not matches(path, allowed_paths):
            violations.append(f"{path}: banned extension")
        file_path = repo / path
        if not file_path.is_file():
            continue  # deleted in the working tree, still in the index
        size = file_path.stat().st_size
        if max_file_bytes is not None and size > max_file_bytes:
            violations.append(f"{path}: {size} bytes, over the file limit of {max_file_bytes}")
        for i, cap in enumerate(size_caps):
            if fnmatch.fnmatch(path, cap["pattern"]):
                cap_totals[i] += size
        rules = [(rx, name) for rx, name, exempt in content_rules if not matches(path, exempt)]
        if rules:
            data = file_path.read_bytes()
            for rx, name in rules:
                if rx.search(data):
                    violations.append(f"{path}: banned content ({name})")

    for cap, total in zip(size_caps, cap_totals):
        if total > cap["max_total_bytes"]:
            violations.append(
                f"{cap['pattern']}: {total} bytes in total, over the cap of {cap['max_total_bytes']}"
            )
    return sorted(violations)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--policy", type=Path, default=None)
    args = parser.parse_args(argv)
    repo = args.repo.resolve()
    policy_path = args.policy or repo / "scripts" / "tracked_files_policy.json"
    policy = json.loads(policy_path.read_text(encoding="utf-8"))
    violations = check(repo, policy)
    for line in violations:
        print(line)
    if violations:
        print(f"{len(violations)} violation(s) of {policy_path.name}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
