"""Run the isolated macOS measurement client on one sealed, synthetic batch."""

import argparse
import json
import os
import subprocess
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path

import grade


def audio_ready(root, product):
    info = subprocess.check_output([root / "tools/audioinfo"], text=True)
    line = next((x for x in info.splitlines() if "default-in" in x), "")
    if "Splashtop Remote Sound" not in line or "default-out" in line:
        raise ValueError("Need an isolated virtual input and separate output")
    if product == "sky":
        processes = subprocess.check_output(["/bin/ps", "-axo", "comm"], text=True)
        if not any(s.endswith("/Skydive.app/Contents/MacOS/Skydive") for s in processes.splitlines()):
            raise ValueError("No Skydive session")
        if "active 1" not in line:
            raise ValueError("Skydive must already be listening to the virtual input")
    elif "active 0" not in line:
        raise ValueError("Unexpected active listener")


@contextmanager
def workspace(root, bundle):
    # Never launch the main customer build, attach to a user's session,
    # invoke another product, manipulate keyboard shortcuts or switch devices.
    app = (root / bundle).resolve(strict=True)
    script = app / "Contents/Resources/app/main.cjs"
    if root not in app.parents or app.name != "EWork Odyssey.app" or not script.is_file():
        raise ValueError("Expected an isolated measurement build in this run directory")
    program = script.read_bytes()
    if not all(part in program for part in (bytes(root), b"virtual input not selected",
                                           b"Skydive is not running", b"batch inputs changed")):
        raise ValueError("The measurement build does not belong to this run directory")
    subprocess.run(["/usr/bin/codesign", "--verify", "--deep", "--strict", app], check=True)
    with tempfile.TemporaryDirectory(prefix="siren-run-", dir="/tmp") as private:
        stem = Path(private)
        commands, log, errors = [stem / s for s in ("request", "progress", "stderr")]
        os.mkfifo(commands, 0o600)
        for f in (log, errors):
            f.touch(mode=0o600)
        fd = os.open(commands, os.O_RDWR | os.O_NONBLOCK)

        def send(s):
            os.write(fd, (s + "\n").encode("utf-8"))

        with log.open("rb") as out:
            def wait(label, seconds=18):
                deadline = time.monotonic() + seconds
                while time.monotonic() < deadline:
                    pos = out.tell()
                    raw = out.readline()
                    if not raw.endswith(b"\n"):
                        out.seek(pos)
                        time.sleep(0.12)
                        continue
                    line = raw.decode("utf-8", errors="replace")
                    if line.startswith(("QA error", "QA failed", "QA UI error", "QA stopped")):
                        raise RuntimeError(line[:160].strip())
                    if line.startswith(("QA ready ", "QA playing ", "QA done ")):
                        print(line.strip(), flush=True)
                    if line.startswith("QA " + label):
                        return line
                    # The client can stop safely between clips on focus
                    # loss. A completed batch cannot acknowledge another
                    # trial. Exit immediately and keep the partial log.
                    if line.startswith("QA done "):
                        raise RuntimeError("Measurement stopped early before " + label.strip())
                raise TimeoutError("No acknowledgement for " + label)

            try:
                subprocess.run(
                    ["/usr/bin/open", "-n", "--stdin", commands, "--stdout", log, "--stderr", errors,
                     app, "--args", "--isolate"], check=True
                )
                wait("ready ")
                send("info")
                wait("status true false false")
                yield send, wait
            finally:
                try:
                    send("exit")
                finally:
                    os.close(fd)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("product", choices=["check", "siren", "sky"])
    parser.add_argument("round", nargs="?")
    parser.add_argument("name", nargs="?")
    parser.add_argument("--bundle", default="maclab/mac-arm64/EWork Odyssey.app")
    parser.add_argument("--first", type=int, default=1, help="First case, one-based")
    parser.add_argument("--last", type=int, help="Last case inclusive")
    args = parser.parse_args()
    root = grade.root.resolve(strict=True)
    if root.parent != Path(__file__).resolve().parents[2] / "output" or not root.name.startswith("siren-"):
        parser.error("Expected an experiment directory in output/siren-*")
    if args.product == "check":
        import stories

        with workspace(root, args.bundle) as (send, wait):
            send("load " + json.dumps(stories.canvas("resize")["initial"], ensure_ascii=False))
            wait("preview ")
            send("canvas")
            if '"writable":true' not in wait("canvas info"):
                raise ValueError("Fixture did not expose the board controls")
            send("load " + json.dumps(stories.table("adjust")["initial"], ensure_ascii=False))
            if '"grid":true' not in wait("preview "):
                raise ValueError("Fixture did not expose the spreadsheet")
            print("Board and spreadsheet ready. No microphone, account session or playback started.")
        return
    if not args.round or not args.name:
        parser.error("Provide a sealed round and a new result name")
    label = grade.safe(args.name) + "-" + args.product
    tasks = grade.getdata(args.round)
    end = len(tasks) if args.last is None else args.last
    if not 1 <= args.first <= end <= len(tasks):
        parser.error("Invalid inclusive range")
    target = root / "runs" / (label + ".ndjson")
    if target.exists():
        parser.error("Choose an unused result name")
    audio_ready(root, args.product)
    with workspace(root, args.bundle) as (send, wait):
        audio_ready(root, args.product)
        send(f"run {args.product} {args.name} {args.round} {args.first - 1} {end}")
        wait("begin ")
        for i in range(args.first, end + 1):
            wait(f"trial {i} ", 150)
        wait(f"done {args.name}")
    name, scores = grade.load(label, tasks)
    if list(scores) != list(tasks)[args.first - 1:end]:
        raise ValueError("Missing or reordered jobs")
    invalid = [key for key, row in scores.items() if row["status"] == "无效"]
    if invalid:
        raise ValueError("Invalid observations " + ", ".join(invalid))
    print(name, target.name, len(scores), "observations")


if __name__ == "__main__":
    main()
