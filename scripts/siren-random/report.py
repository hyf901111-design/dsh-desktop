"""Local, portable, paired audio report from the same verified runs as grade.py."""

import argparse
import base64
import io
import json
import statistics
import wave
from pathlib import Path

import grade
from draw import F, P, types


def wav(path):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", ""))
        out.writeframes(path.read_bytes())
    return base64.b64encode(buf.getvalue()).decode("ascii")


def result(score):
    # Deliberately omit raw service payloads, speech logs and machine paths.
    keys = ("status", "ms", "reason", "steps", "first", "final", "gaps", "recognitionSteps", "firstActions",
            "early", "wrongChoice", "unresolvedClicks")
    return {**{k: score.get(k) for k in keys}, "strict": grade.strict_completion(score)}


def paired(label, first, second, note, clips):
    tasks, runs = grade.compare(label, first, second)
    names = [name for name, _ in runs]
    a, b = [data for _, data in runs]
    cases, changes, times, late = [], [], [], []
    for key, t in tasks.items():
        if not t["negative"]:
            x, y = (s[key]["status"] == "完成" for s in (a, b))
            changes.append(100 * (y - x))
            if x and y:
                times.append(a[key]["ms"] - b[key]["ms"])
                if grade.strict_completion(a[key]) and grade.strict_completion(b[key]):
                    late.append(times[-1])
        recordings = []
        for part in t["clips"]:
            file = grade.root / "fixtures" / label / part["file"]
            if part["sha256"] not in clips:
                clips[part["sha256"]] = wav(file)
            recordings.append(part["sha256"])
        cases.append(
            {
                "id": key, "kind": t["kind"], "negative": t["negative"], "voice": t["speaker"],
                "pauseIntent": t.get("pauseIntent"), "speed": t["rate"], "noise": t["noise"], "acoustics": t.get("acoustics"), "audio": recordings,
                "words": t["phrases"], "start": a[key]["initial"], "goals": t["stages"],
                "a": result(a[key]), "b": result(b[key]), "geometry": a[key].get("geometry"),
            }
        )
    return {
        "round": label, "desk": names, "note": note, "cases": cases,
        "pp": grade.interval(changes, statistics.mean),
        "ms": grade.interval(times, statistics.median),
        "strictMs": grade.interval(late, statistics.median),
        "source": "随机停顿" if all(t.get("pauseIntent") for t in tasks.values()) else "自由出句" if any(t.get("source") for t in tasks.values()) else "随机组合",
        "deck": next(iter(tasks.values()))["deck"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pair", nargs=4, action="append", required=True, metavar=("ROUND", "A", "B", "NOTE"))
    args = parser.parse_args()
    clips = {}
    rounds = [paired(*pair, clips) for pair in args.pair]
    values = {"page": P, "type": types, **{field: names for field, names in F.values()}}
    data = json.dumps({"rounds": rounds, "values": values, "clips": clips}, ensure_ascii=False, separators=(",", ":"))
    html = Path(__file__).with_name("report.html").read_text()
    out = grade.root / "proof" / "对比详情.html"
    out.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Keep dynamic strings inert even in a local file without a web server.
    out.write_text(html.replace("<!--JSON-->", data.replace("<", "\\u003c")), encoding="utf-8")
    print(out.name, len(rounds), "pairs", len(clips), "clips", out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
