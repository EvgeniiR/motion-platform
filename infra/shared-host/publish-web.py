#!/usr/bin/env python3
"""Stage a verified Motion distribution and optionally switch the active shell."""
import argparse
import base64
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("release", help="directory under releases/ containing web/")
parser.add_argument("--activate", action="store_true")
args = parser.parse_args()
if not re.fullmatch(r"[A-Za-z0-9_-]+", args.release):
    parser.error("Invalid release directory name")

def integrity(data):
    return "sha256-" + base64.b64encode(hashlib.sha256(data).digest()).decode()

def publish():
    source = Path("releases") / args.release / "web"
    builds = Path("builds")
    entries = json.loads((source / "precache.json").read_bytes())
    paths = set()
    for entry in entries:
        name = entry["path"]
        if (not re.fullmatch(r"[\w.-]+(?:/[\w.-]+)*", name)
            or any(part.startswith(".") for part in name.split("/"))
            or not (name.startswith("assets/") or name.endswith(".html"))
            or name in paths):
            raise ValueError("Unexpected or repeated asset path")
        if integrity((source / name).read_bytes()) != entry["integrity"]:
            raise ValueError("Integrity mismatch for " + name)
        paths.add(name)
    files = {p.relative_to(source).as_posix() for p in source.rglob("*") if p.is_file()}
    if files != paths | {"sw.js", "precache.json"} or "index.html" not in paths:
        raise ValueError("Incomplete release")
    if integrity((source / "precache.json").read_bytes()) not in (source / "sw.js").read_text():
        raise ValueError("The service worker does not pin this manifest")

    shells = builds / "releases"
    shells.mkdir(parents=True, exist_ok=True)
    target = shells / args.release
    with tempfile.TemporaryDirectory(dir=builds) as temp:
        stage = Path(temp) / "shell"
        stage.mkdir()
        for name in sorted(files):
            src = source / name
            if name.startswith("assets/"):
                dest = builds / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                if dest.exists():
                    if src.read_bytes() != dest.read_bytes():
                        raise ValueError("Immutable asset collision for " + name)
                    continue
                staged_file = Path(temp) / "asset"
                shutil.copyfile(src, staged_file)
                staged_file.chmod(0o644)
                staged_file.replace(dest)
            else:
                dest = stage / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dest)
                dest.chmod(0o644)
        if target.exists():
            staged_files = {p.relative_to(stage) for p in stage.rglob("*") if p.is_file()}
            target_files = {p.relative_to(target) for p in target.rglob("*") if p.is_file()}
            if staged_files != target_files or any(
                (target / p).read_bytes() != (stage / p).read_bytes() for p in staged_files
            ):
                raise ValueError("Release ID already names a different shell")
        else:
            stage.rename(target)
        if args.activate:
            pointer = Path(temp) / "current"
            pointer.symlink_to(Path("releases") / args.release)
            pointer.replace(builds / "current")
    print(("Activated " if args.activate else "Staged ") + args.release)

if __name__ == "__main__":
    os.umask(0o022)
    with Path(".publish-web.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        publish()
