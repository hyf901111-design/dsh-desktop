"""Local, portable, paired audio report from the same verified runs as grade.py."""

import argparse
import base64
import hashlib
import io
import json
import statistics
import tempfile
import wave
from pathlib import Path

import grade
from draw import F, P, types


def wav(frames):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", ""))
        out.writeframes(frames)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def result(score):
    # Deliberately omit raw service payloads, speech logs and machine paths.
    keys = ("status", "ms", "reason", "steps", "first", "final", "gaps", "recognitionSteps", "firstActions",
            "early", "wrongChoice", "unresolvedClicks")
    return {**{k: score.get(k) for k in keys}, "strict": grade.strict_completion(score)}


def session_key(scores, tasks):
    # A human-readable build label is insufficient. Include the observer
    # protocol, audio route and deadline. Never export machine identifiers.
    sides = []
    for run in scores:
        signatures = {
            (s["product"], s["rev"], s["listenerBuild"], s["sceneVersion"], s["traceVersion"], route, tasks[k]["window"])
            for k, s in run.items() for route in map(tuple, s["route"])
        }
        if len(signatures) != 1 or not all(s["listenerBuild"] and s.get("geometry") for s in run.values()):
            return None
        sides.append(signatures.pop())
    return tuple(sides)


def intervals(cases):
    changes, times, late = [], [], []
    for case in cases:
        if case["negative"]:
            continue
        a, b = case["a"], case["b"]
        changes.append(100 * ((b["status"] == "完成") - (a["status"] == "完成")))
        if a["status"] == b["status"] == "完成":
            times.append(a["ms"] - b["ms"])
            if a["strict"] and b["strict"]:
                late.append(times[-1])
    return {
        "pp": grade.interval(changes, statistics.mean),
        "ms": grade.interval(times, statistics.median),
        "strictMs": grade.interval(late, statistics.median),
    }


def batches(rounds):
    # Pool complete pairs only. Do not average per-round percentages
    # or medians. Every audio clip and task receives weight just once.
    for field in ("round", "deck"):
        grade.require(len({r[field] for r in rounds}) == len(rounds), "Repeated " + field)
    groups = {}
    for i, item in enumerate(rounds):
        key = (tuple(item["desk"]), item["cohort"] or i)
        groups.setdefault(key, []).append(i)
    summaries = []
    for members in groups.values():
        group = {"members": members}
        if len(members) > 1:
            cases = [c for i in members for c in rounds[i]["cases"]]
            hashes = [h for c in cases for h in c["audio"]]
            grade.require(len({c["id"] for c in cases}) == len(cases), "Repeated task in batch")
            grade.require(len(set(hashes)) == len(hashes), "Repeated audio in batch")
            group.update(intervals(cases))
        summaries.append(group)
    return summaries


def paired(label, first, second, note, clips):
    tasks, runs = grade.compare(label, first, second)
    return observations(label, tasks, runs, note, clips)


def observations(label, tasks, runs, note, clips):
    names = [name for name, _ in runs]
    a, b = [data for _, data in runs]
    cases = []
    for key, t in tasks.items():
        recordings = []
        for part in t["clips"]:
            file = grade.root / "fixtures" / label / part["file"]
            if part["sha256"] not in clips:
                clips[part["sha256"]] = file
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
        "cohort": session_key([a, b], tasks), **intervals(cases),
        "source": "随机停顿" if all(t.get("pauseIntent") for t in tasks.values()) else "自由出句" if any(t.get("source") for t in tasks.values()) else "随机组合",
        "deck": next(iter(tasks.values()))["deck"],
    }


def write_page(out, metadata, clips):
    # Keep the JSON small enough for the browser to parse in one string.
    # Base64 has no '<' characters. Each clip is inert text and is only
    # read by the player when the corresponding observation is opened.
    template = Path(__file__).with_name("report.html").read_text(encoding="utf-8")
    start, end = template.split("<!--RECORDINGS-->")
    data = json.dumps(metadata, ensure_ascii=False, separators=(",", ":"))
    out.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as staging:
        page = Path(staging) / out.name
        with page.open("w", encoding="utf-8") as stream:
            stream.write(start.replace("<!--JSON-->", data.replace("<", "\\u003c")))
            for digest, path in clips.items():
                frames = path.read_bytes()
                grade.require(hashlib.sha256(frames).hexdigest() == digest, "Recording changed during export")
                stream.write(f'<script type="application/octet-stream" id="wav-{digest}">{wav(frames)}</script>\n')
            stream.write(end)
        page.replace(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pair", nargs=4, action="append", required=True, metavar=("ROUND", "A", "B", "NOTE"))
    args = parser.parse_args()
    clips = {}
    rounds = [paired(*pair, clips) for pair in args.pair]
    export(rounds, clips)


def export(rounds, clips, *, diagnostic=False):
    comparisons = batches(rounds)
    for item in rounds:
        del item["cohort"]
    values = {"page": P, "type": types, **{field: names for field, names in F.values()}}
    out = grade.root / "proof" / ("Siren随机指令复核.html" if diagnostic else "对比详情.html")
    write_page(out, {"rounds": rounds, "comparisons": comparisons, "values": values, "diagnostic": diagnostic}, clips)
    print(out.name, len(rounds), "pairs", len(clips), "clips", out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
