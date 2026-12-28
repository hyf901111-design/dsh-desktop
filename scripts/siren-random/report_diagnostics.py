"""Recompute a local Siren PCM comparison. Never combine this path with a live listener."""

import argparse
import hashlib
import json
import re
from pathlib import Path

import grade
import report
from grade import require


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_segment(parent, segment, seal):
    # Only sidecars in the local build area can supply recordings. Never follow
    # absolute paths, unsigned references, or links outside the area.
    parent = parent.resolve()
    path = (parent / segment["source"]).resolve()
    require(not Path(segment["source"]).is_absolute() and parent in path.parents
            and path.parent.name == "diagnostics" and path.name == grade.safe(segment["run"]) + "-pcm.ndjson",
            "Expected a local diagnostic segment")
    scope = path.parent.parent
    program = scope / "program.sha256"
    deck = scope / "fixtures" / seal.parent.name / seal.name
    require(all(scope in ref.resolve().parents for ref in (program, deck)), "Escaped diagnostic scope")
    raw = path.read_bytes()
    require(hashlib.sha256(raw).hexdigest() == segment["sha256"] and digest(program) == segment["programSHA"]
            and digest(deck) == segment["sealSHA"] == digest(seal), "Diagnostic artifacts changed")
    return [json.loads(line) for line in raw.splitlines()]


def evaluate(row, task, rev):
    require(row["product"] == "pcm" and row["rev"] == rev and row.get("commandModel") is True
            and row.get("traceVersion") == 2 and row.get("geometry"), "Incompatible diagnostic observer")
    require(len(row["audio"]) == len(task["clips"]) and all(
        part["source"] == "pcm" and part["device"] == "file" and "listener" not in part
        and 0 <= part["maxLag"] <= 42 for part in row["audio"]
    ), "Not a complete file-input observation")
    result = grade.audit(row, task)
    require(result["status"] != "无效", "Invalid diagnostic result")
    result.update(recognitionSteps=grade.recognition_steps(row, task), listenerBuild=None)
    return result


def paired(label, clips):
    tasks = grade.getdata(label)
    manifest = grade.root / "proof" / (label + "-paired.json")
    metadata = json.loads(manifest.read_text())
    versions = metadata["versions"]
    require(len(versions) == len(set(versions)) == 2 and all(re.fullmatch("[a-f0-9]{7,40}", v) for v in versions),
            "Expected two distinct Siren revisions")
    seal = grade.root / "fixtures" / label / "seal.json"
    scores = [{}, {}]
    programs = [set(), set()]
    for segment in metadata["source"]:
        require(segment["side"] in ("A", "B"), "Unknown side")
        side = "AB".index(segment["side"])
        rows = read_segment(grade.root.parent, segment, seal)
        programs[side].add(segment["programSHA"])
        start, end = segment["range"]
        require(1 <= start <= end <= len(tasks) and [row["id"] for row in rows] == list(tasks)[start - 1:end],
                "Diagnostic segment does not match the random draw")
        for row in rows:
            key = row["id"]
            require(key not in scores[side], "Repeated diagnostic observation")
            scores[side][key] = evaluate(row, tasks[key], versions[side])
    require(all(run.keys() == tasks.keys() for run in scores) and all(len(p) == 1 for p in programs),
            "Need one consistent, complete observation per revision")
    grade.same_observer(*scores)
    grade.same_geometry(*scores)
    a, b = scores
    require(all(a[k][f] == b[k][f] for k in tasks for f in ("initial", "route")), "Different initial UI or audio")
    # Ignore all precomputed score fields. Export only the same sanitized
    # playback and scoring data used by the ordinary report.
    runs = [("Siren " + v, s) for v, s in zip(versions, scores)]
    note = "两版均启用指令规划。合成语音送入独立诊断客户端，测量从语音结束到界面达标的等待时间。"
    return report.observations(label, tasks, runs, note, clips)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rounds", nargs="+", help="Sealed rounds, in chronological order")
    args = parser.parse_args()
    clips = {}
    rounds = [paired(label, clips) for label in args.rounds]
    report.export(rounds, clips, diagnostic=True)


if __name__ == "__main__":
    main()
