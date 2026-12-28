"""macOS file-input diagnostics. Never launches a foreground or a competitor run."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

import grade


def check_bundle(root):
    output = Path(__file__).resolve().parents[2] / "output"
    if root.parent != output or not re.fullmatch(r"siren-pcm-[a-z0-9-]+", root.name):
        raise ValueError("Expected an isolated output/siren-pcm-* directory")
    app = (root / "maclab/mac-arm64/EWork Odyssey.app").resolve(strict=True)
    if root not in app.parents:
        raise ValueError("Unexpected diagnostic application")
    resources = app / "Contents/Resources"
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", app], check=True)
    native = (resources / "native/research-voice.node").read_bytes()
    program = (resources / "app/main.cjs").read_bytes()
    if (b"__fileFrame" not in native or b"__fileTiming" not in native or
            b"__testAuthorize" in native or b"installTapOnBus:bufferSize:format:block:" in native or
            any(s not in program for s in (bytes(root), b"file-only", b"__fileFrame", b"prohibited"))):
        raise ValueError("This client cannot receive isolated file input")
    return app


def process(app, command, count, command_model=False):
    with tempfile.TemporaryDirectory(prefix="siren-pcm-", dir="/tmp") as folder:
        pipe, log, errors = [Path(folder) / s for s in ("commands", "log", "errors")]
        os.mkfifo(pipe, 0o600)
        log.touch()
        errors.touch()
        with open(pipe, "r+b", buffering=0) as commands, log.open("rb") as stream:
            def wait(prefix, timeout=25):
                deadline = time.monotonic() + timeout
                while time.monotonic() < deadline:
                    pos = stream.tell()
                    line = stream.readline()
                    if not line.endswith(b"\n"):
                        stream.seek(pos)
                        time.sleep(0.08)
                        continue
                    msg = line.decode(errors="replace").strip()
                    if msg.startswith(("QA error", "QA failed", "QA UI error", "QA stopped")):
                        raise RuntimeError(msg[:180])
                    if msg.startswith("QA done ") and not prefix.startswith("done "):
                        raise RuntimeError("Stopped early. Inspect the last diagnostic record.")
                    if msg.startswith("QA " + prefix):
                        print(msg.split(" {")[0][:120], flush=True)
                        return
                raise TimeoutError("No diagnostic acknowledgement: " + prefix)

            try:
                subprocess.run(["/usr/bin/open", "-gn", "--stdin", pipe, "--stdout", log,
                                "--stderr", errors, app, "--args", "--isolate",
                                *(["--siren-command-model"] if command_model else [])], check=True)
                wait("hidden file-only")
                wait("ready ")
                commands.write((command + "\n").encode())
                wait("begin ")
                for _ in range(count):
                    wait("playing ")
                    wait("trial ", 150)
                wait("done ")
            finally:
                commands.write(b"exit\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("round")
    parser.add_argument("name")
    parser.add_argument("--first", type=int, default=1)
    parser.add_argument("--last", type=int)
    parser.add_argument("--command-model", action="store_true",
                        help="Allow signed-in Siren text planning for this isolated file diagnostic")
    args = parser.parse_args()
    root = grade.root.resolve(strict=True)
    app = check_bundle(root)
    name = grade.safe(args.name)
    tasks = grade.getdata(args.round)
    end = len(tasks) if args.last is None else args.last
    if not 1 <= args.first <= end <= len(tasks):
        parser.error("Invalid inclusive range")
    target = root / "diagnostics" / (name + "-pcm.ndjson")
    if target.exists():
        parser.error("Use a new diagnostic name")
    process(app, f"run pcm {name} {args.round} {args.first - 1} {end}", end - args.first + 1, args.command_model)
    records = [json.loads(line) for line in target.read_text().splitlines()]
    if [r["id"] for r in records] != list(tasks)[args.first - 1:end]:
        raise ValueError("Incomplete file diagnostics")
    for r in records:
        if r.get("commandModel", False) is not args.command_model:
            raise ValueError("Diagnostic command model configuration mismatch")
        if r["product"] != "pcm" or any(p.get("source") != "pcm" or p.get("device") != "file" or
                                        "listener" in p or p["maxLag"] > 42 for p in r["audio"]):
            raise ValueError("Not a file-only run")
        s = grade.audit(r, tasks[r["id"]])
        if s["status"] == "无效":
            raise ValueError("Incomplete trial " + s["id"])
        print("PCM", s["id"], s["status"], s["ms"])
    print("File-input diagnostics only. Do not include in microphone or Skydive results.")


if __name__ == "__main__":
    main()
