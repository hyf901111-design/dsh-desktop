"""Run the isolated macOS measurement client on one sealed, synthetic batch."""

import argparse
import json
import os
import re
import subprocess
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path

import grade


def selected_input(root):
    info = subprocess.check_output([root / "tools/audioinfo"], text=True, timeout=4)
    lines = [x for x in info.splitlines() if "default-in" in x]
    match = re.fullmatch(r"(\d+) Splashtop Remote Sound default-in  active ([01]) \d+ \d+", lines[0]) if len(lines) == 1 else None
    if not match:
        raise ValueError("Need an isolated virtual input and separate output")
    return match[1], match[2] == "1"


def audio_ready(root, product):
    device, active = selected_input(root)
    if product == "siren":
        if active:
            raise ValueError("Unexpected active listener")
        return device, None
    if product != "sky" or not active:
        raise ValueError("Skydive must be listening to the virtual input")
    try:
        stamp = subprocess.check_output([root / "tools/listener", "sky", device], text=True, timeout=4).strip()
    except subprocess.CalledProcessError as e:
        raise ValueError("Could not verify the official input listener") from e
    proof = re.fullmatch(r"ready sky (\d+) ([a-zA-Z0-9._-]{3,101})", stamp)
    if not proof or proof[1] != device:
        raise ValueError("Wrong active input listener")
    return device, proof[2]


def await_voice(root, send, wait, seconds):
    # Never invoke another app. Only observe this workspace and a code
    # signature on the designated test input, with a bounded timeout.
    deadline = time.monotonic() + seconds
    since, last = None, None
    while time.monotonic() < deadline:
        send("info")
        focus = wait("status ").startswith("QA status true false false ")
        try:
            identity = audio_ready(root, "sky") if focus else None
        except ValueError:
            identity = None
        now = time.monotonic()
        if not identity or identity != last:
            since, last = now, identity
        elif since is not None and now - since >= 2 and now < deadline:
            return identity
        time.sleep(0.25)
    raise TimeoutError("No verified Skydive voice session with the test window in focus")


@contextmanager
def workspace(root, bundle, require_monitor=False):
    # Never launch the main customer build, attach to a user's session,
    # invoke another product, manipulate keyboard shortcuts or switch devices.
    app = (root / bundle).resolve(strict=True)
    script = app / "Contents/Resources/app/main.cjs"
    if root not in app.parents or app.name != "EWork Odyssey.app" or not script.is_file():
        raise ValueError("Expected an isolated measurement build in this run directory")
    program = script.read_bytes()
    if require_monitor and b"unexpected input owner" not in program:
        raise ValueError("This build cannot verify the signed listener")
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
    parser.add_argument("--await-voice", type=int, default=0,
                        help="Open the test workspace first and wait up to 300 seconds for manual Skydive activation")
    args = parser.parse_args()
    if args.await_voice and (args.product != "sky" or not 3 <= args.await_voice <= 300):
        parser.error("--await-voice requires sky and 3 to 300 seconds")
    root = grade.root.resolve(strict=True)
    if root.parent != Path(__file__).resolve().parents[2] / "output" or not root.name.startswith("siren-"):
        parser.error("Expected an experiment directory in output/siren-*")
    if args.product == "check":
        import stories

        with workspace(root, args.bundle) as (send, wait):
            def check_layout():
                send("geometry")
                return grade.validate_geometry(wait("geometry ").removeprefix("QA geometry ").strip())

            send("load " + json.dumps(stories.canvas("resize")["initial"], ensure_ascii=False))
            wait("preview ")
            board_layout = check_layout()
            send("canvas")
            if '"writable":true' not in wait("canvas info"):
                raise ValueError("Fixture did not expose the board controls")
            send("load " + json.dumps(stories.table("adjust")["initial"], ensure_ascii=False))
            if '"grid":true' not in wait("preview "):
                raise ValueError("Fixture did not expose the spreadsheet")
            if check_layout() == board_layout:
                raise ValueError("Board and spreadsheet produced the same geometry")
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
    if args.await_voice:
        selected_input(root)
    else:
        identity = audio_ready(root, args.product)
    with workspace(root, args.bundle, args.product == "sky") as (send, wait):
        if args.await_voice:
            print("Waiting for Skydive voice and the test workspace in front. No audio sent.", flush=True)
            identity = await_voice(root, send, wait, args.await_voice)
        if audio_ready(root, args.product) != identity:
            raise ValueError("Input changed during preflight")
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
