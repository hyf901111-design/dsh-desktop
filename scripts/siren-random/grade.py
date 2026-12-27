"""Grade one randomized trial or compare complete, matched trials. Never infer a product from a filename."""

import collections
import csv
import hashlib
import json
import math
import os
import random
import re
import statistics as st
import sys
import unicodedata
from pathlib import Path

root = Path(os.environ.get("SIREN_ROUNDS_DIR", "output/siren-random"))


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def safe(s):
    require(re.fullmatch(r"[a-z0-9-]+", s), "Invalid run name")
    return s


def getdata(r):
    d = root / "fixtures" / safe(r)
    seal = json.loads((d / "seal.json").read_text())
    for name in ("oracle", "play"):
        require(
            hashlib.sha256((d / (name + ".json")).read_bytes()).hexdigest() == seal[name],
            name + " changed after generation",
        )
    original = json.loads((d / "oracle.json").read_text())
    oracle = original["cases"]
    play = json.loads((d / "play.json").read_text())
    require(
        original["round"] == seal["round"] == r
        and 0 < len(oracle) == len(play) == seal["cases"] == len({a["id"] for a in oracle}),
        "Wrong batch or repeated task",
    )
    for a, b in zip(oracle, play):
        require(
            all(a[key] == b[key] for key in ("id", "initial", "window", "gap"))
            and len(a["phrases"]) == len(b["audio"]) == len(a["stages"]),
            "Control file and expected result disagree",
        )
        for f in b["audio"]:
            require(re.fullmatch(r"[a-z0-9-]+\.s16", f["file"]), "Bad clip path")
            raw = (d / f["file"]).read_bytes()
            require(
                hashlib.sha256(raw).hexdigest() == f["sha256"] and len(raw) / 32 - 700 == f["tail"],
                "Invalid audio",
            )
        a.update(clips=b["audio"], deck=seal["play"], round=r)
    return {a["id"]: a for a in oracle}


def goals(s, expect):
    result = dict(s)
    if s["page"] != expect["page"]:
        result = {
            k: v for k, v in result.items() if k in ["left", "right", "draft", "modal", "violations"]
        }
        default = {
            "scheduled": {"query": "", "status": "all", "type": "all"},
            "knowledge": {"query": "", "library": "files"},
            "plugin": {"query": "", "category": "plugins"},
        }
        result.update(default.get(expect["page"], {}))
    result.update(expect)
    return result


def off_target(previous, goal, final):
    # Navigating opens the target page with its own defaults. A requested page
    # with an untouched filter is incomplete. A different filter is still wrong.
    initial = goals(previous, {"page": goal["page"]})
    return any(value not in (goal.get(key), initial.get(key), previous.get(key))
               for key, value in final.items())


def state(m):
    return {k: v for k, v in m.items() if k not in ("clicks", "clicked")}


def validate_geometry(value):
    require(isinstance(value, str) and re.fullmatch("[a-f0-9]{64}", value), "Invalid control geometry")
    return value


def same_geometry(a, b):
    # Archived recordings have no geometry hash. Do not silently compare
    # either a partially upgraded run or a new recording to a legacy one.
    require(a.keys() == b.keys() and all(a[k].get("geometry") == b[k].get("geometry") for k in a),
            "Rendered control geometry differs")


def same_observer(*runs):
    require(len({(s["sceneVersion"], s["traceVersion"]) for run in runs for s in run.values()}) == 1,
            "Cannot compare different observers")


def first_actions(audio, timeline, before):
    """Time the first observed change of each turn, not an earlier turn's retained selection."""
    times = [None] * len(audio)
    turn, count = 0, 0
    for t, view in timeline:
        while turn + 1 < len(audio) and t >= audio[turn + 1]["start"]:
            turn += 1
        current = state(view)
        clicks = view.get("clicks", 0)
        if (current != before or clicks > count) and times[turn] is None:
            times[turn] = round(t - audio[turn]["tail"], 2)
        before, count = current, clicks
    return times


def correction_path(before, goal, timeline):
    """Detect a wrong first choice even when the final frame eventually recovers."""
    from draw import F

    field, options = F[goal["page"]]
    wanted = options[goal[field]]
    off_target, unresolved, previous = False, False, 0
    for _, view in timeline:
        if state(view) not in (before, goal):
            off_target = True
        count = view.get("clicks", 0)
        if count < previous or count > previous + 1:
            unresolved = True
        if count > previous:
            # The tab may include its live item count. Clicking the
            # already-active but rejected tab can leave no state change.
            label = re.sub(r"\s+", "", view.get("clicked") or "")
            label = re.sub(r"(?:\d+|[（(]\d+[）)])$", "", label)
            if label not in options.values():
                unresolved = True
            elif label != wanted:
                off_target = True
        previous = count
    return {"wrongChoice": off_target, "unresolvedClicks": unresolved}


def strict_completion(s):
    # Additional sensitivity check. Leave the original endpoint score intact.
    return (s["status"] == "完成" and not s["early"] and not s.get("wrongChoice")
            and not s.get("unresolvedClicks") and
            all(v is not None and v >= 0 for v in s["firstActions"]))


def audit(r, task):
    before = r["initial"]
    start = task["initial"]
    require(
        all(before["query" if k == "search" else k] == v for k, v in start.items()), "Bad initial state"
    )
    require(
        before["draft"] and before["violations"] == 0 and not before["modal"], "Unsafe initial state"
    )
    require(
        r["round"] == task["round"] and r["id"] == task["id"] and r["deck"] == task["deck"],
        "Wrong batch or trial",
    )
    require(len(r["audio"]) <= len(task["clips"]), "Unexpected extra audio")
    gaps = []
    for i, (clip, played) in enumerate(zip(task["clips"], r["audio"])):
        require(
            clip["sha256"] == played["sha256"]
            and abs(played["duration"] - 700 - clip["tail"]) < 0.01
            and abs(played["tail"] - played["start"] - clip["tail"]) < 0.01
            and played["rate"] in (44100, 48000)
            and abs(played["expected"] - played["duration"] - 610) < 0.02
            and played["ok"]
            and abs(played["elapsed"] - played["expected"]) <= 42,
            "Audio identity, duration or clock mismatch",
        )
        if i:
            gap = played["start"] - r["audio"][i - 1]["tail"]
            require(gap >= task["gap"] - 5, "Overlapping or reordered turns")
            gaps.append(round(gap))
    score = {
        "id": r["id"],
        "kind": task["kind"],
        "voice": task["speaker"],
        "phrases": " / ".join(task["phrases"]),
        "status": "无效",
        "ms": None,
        "signed": None,
        "first": None,
        "goal": task["stages"],
        "reason": r.get("problem") or "",
        "final": r["final"],
        "early": False,
        "model": r.get("recognition", ""),
        "gaps": gaps,
        "route": [(part["device"], part["rate"]) for part in r["audio"]],
    }
    score.update(initial=before, rev=r["rev"], product=r["product"], deck=r["deck"],
                 sceneVersion=r.get("sceneVersion", 1), traceVersion=r.get("traceVersion", 0))
    require(type(score["sceneVersion"]) is int and score["sceneVersion"] > 0 and
            type(score["traceVersion"]) is int and score["traceVersion"] >= 0,
            "Invalid observer version")
    if "geometry" in r:
        score["geometry"] = validate_geometry(r["geometry"])
    if r.get("problem") == "unexpected mutation" or not r["final"]["draft"] or r["final"]["violations"]:
        score.update(status="误操作", reason="草稿或服务发生意外变化")
        return score
    if (
        score["reason"]
        or len(r["audio"]) != len(task["stages"])
        or any(e["type"] == "focus" for e in r["events"])
    ):
        if not score["reason"]:
            score["reason"] = "焦点变化或输入未完成"
        return score
    timeline = sorted(
        ((ev["at"], ev["value"]) for ev in r["events"] if ev["type"] == "render"), key=lambda x: x[0]
    )
    require(
        (r["observedUntil"] - r["audio"][-1]["tail"]) >= task["window"] - 5,
        "Incomplete observation window",
    )
    changed = [(t, v) for t, v in timeline if state(v) != before]
    clicks = [(t, v) for t, v in timeline if v.get("clicks", 0)]
    if any(t < r["audio"][0]["start"] - 30 for t, _ in changed + clicks):
        score["reason"] = "播放前已出现界面动作"
        return score
    clean = all(
        v["draft"] and not v["modal"] and not v["violations"]
        for v in [r["final"]] + [v for _, v in timeline]
    )
    score["first"] = (
        round(min([t for t, _ in changed + clicks]) - r["audio"][0]["tail"])
        if changed + clicks
        else None
    )
    if task["negative"]:
        good = clean and not changed and not clicks and r["final"] == before
        score["status"] = "未操作" if good else "误操作"
        score["reason"] = "" if good else "反例触发动作"
        return score
    score["firstActions"] = first_actions(r["audio"], timeline, before)
    if task["kind"] == "correct":
        require(len(task["stages"]) == 1, "Expected one explicit correction")
        score.update(correction_path(before, goals(before, task["stages"][0]), timeline))
    previous = before
    for i, (sample, expected) in enumerate(zip(r["audio"], task["stages"])):
        goal = goals(previous, expected)
        require(goal != previous, "No action required")
        stop = (
            r["audio"][i + 1]["start"]
            if i + 1 < len(r["audio"])
            else min(r["observedUntil"] + 1, sample["tail"] + task["window"])
        )
        rows = [(t, v) for t, v in timeline if sample["start"] - 30 <= t < stop]
        final = state(rows[-1][1]) if rows else previous
        if i == len(r["audio"]) - 1 and r["final"] != final:
            clean = False
        if not clean or final != goal:
            score["status"] = "未完成"
            if not clean or off_target(previous, goal, final):
                score["status"] = "误操作"
            elif changed or final != before:
                score["status"] = "部分完成"
            score["reason"] = (
                "草稿、弹窗或服务写入异常"
                if not clean
                else ("第" + str(i + 1) + "步未达标，" if len(task["stages"]) > 1 else "")
                + "、".join(k + "应为" + str(v) for k, v in goal.items() if final.get(k) != v)
            ) or "未完成目标"
            return score
        # Only the last continuous interval in which the entire goal is satisfied counts.
        achieved = None
        for t, v in rows:
            if state(v) != goal:
                achieved = None
            elif achieved is None:
                achieved = t
        if achieved is None:
            score["reason"] = "缺少界面达标事件"
            return score
        gap = round(achieved - sample["tail"], 2)
        if gap < 0:
            score["early"] = True
        score.setdefault("steps", []).append(gap)
        previous = goal
    score["signed"] = score["steps"][-1]
    score["ms"] = max(score["signed"], 0)
    score["status"] = "完成"
    return score


def spoken_text(s):
    text = unicodedata.normalize("NFKC", s).casefold()
    return "".join(c for c in text if not c.isspace() and not unicodedata.category(c).startswith("P"))


def recognition_steps(record, task):
    """Non-scoring, per-playback diagnostics. No raw recognition text in exports."""
    if record["product"] not in ("siren", "pcm"):
        return []
    steps = []
    for i, clip in enumerate(record["audio"]):
        stop = (record["audio"][i + 1]["start"] if i + 1 < len(record["audio"])
                else record["observedUntil"] + 1)
        expected = spoken_text(task["phrases"][i])
        step = {}
        for name, kind in [("device", "device.utterance"), ("cloud", "cloud.final")]:
            events = [e for e in record["events"] if e["type"] == kind and clip["start"] <= e["at"] < stop
                      and isinstance(e.get("value"), str) and spoken_text(e["value"])]
            step[name] = {
                "count": len(events),
                "match": len(events) == 1 and spoken_text(events[0]["value"]) == expected,
                "ms": round(events[-1]["at"] - clip["tail"]) if events else None,
            }
        device, cloud = step["device"], step["cloud"]
        if max(device["count"], cloud["count"]) > 1:
            step["group"] = "split"
        elif not (device["count"] or cloud["count"]):
            step["group"] = "empty"
        elif device["match"] and cloud["match"]:
            step["group"] = "both"
        elif device["match"] or cloud["match"]:
            step["group"] = "device" if device["match"] else "cloud"
        else:
            step["group"] = "different"
        steps.append(step)
    return steps


def listener_version(product, audio):
    """Require one consistent signed-input observation for every Skydive phrase."""
    if not audio:
        return None  # The ordinary completeness check rejects an unplayed task.
    if product == "siren" and all("listener" not in part for part in audio):
        return None  # Historical comparisons predate the input monitor.
    builds = set()
    for part in audio:
        proof = part.get("listener")
        require(isinstance(proof, dict) and proof.get("product") == product,
                "Missing or mismatched verified listener")
        version = proof.get("build")
        require(isinstance(version, str) and re.fullmatch(r"[a-zA-Z0-9._-]{3,101}", version),
                "Invalid listener build")
        builds.add(version)
    require(len(builds) == 1, "Listener changed during playback")
    return builds.pop()


def load(names, tasks):
    results = {}
    versions = set()
    for name in names.split(","):
        for line in (root / "runs" / (safe(name) + ".ndjson")).read_text().splitlines():
            record = json.loads(line)
            x = audit(record, tasks[record["id"]])
            if x["status"] != "无效":
                x["recognitionSteps"] = recognition_steps(record, tasks[record["id"]])
            key = x["id"]
            require(record["product"] in ("siren", "sky"), "Unknown product")
            version = listener_version(record["product"], record["audio"])
            x["listenerBuild"] = version
            if record["audio"]:
                versions.add((record["product"], record["rev"], version))
            if key in results and results[key]["status"] != "无效":
                raise ValueError("duplicate measured attempt " + key)
            results[key] = x
    require(len(versions) == 1, "Cannot mix products, revisions or empty runs")
    require(len({"geometry" in s for s in results.values()}) == 1, "Inconsistent control geometry records")
    same_observer(results)
    product, rev, version = versions.pop()
    label = "Siren " + rev if product == "siren" else "Skydive " + version
    return label, results


def stats(arr):
    xs = sorted(x for x in arr if x is not None)
    if not xs:
        return None
    return [len(xs), round(st.median(xs)), round(xs[math.ceil(0.9 * len(xs)) - 1])]


def interval(differences, statistic):
    if not differences:
        return None
    if len(differences) == 1:
        # One pair gives a point estimate, but resampling it cannot estimate uncertainty.
        return [round(statistic(differences), 2)]
    rng = random.Random(101)
    # Resample complete user tasks, not individual clauses, keeping each pair together.
    xs = sorted(statistic(rng.choices(differences, k=len(differences))) for _ in range(5000))
    return [round(statistic(differences), 2), round(xs[124], 2), round(xs[4874], 2)]


def compare(r, a, b=None, label=None):
    tasks = getdata(r)
    runs = [load(n, tasks) for n in ([a, b] if b else [a])]
    names = [n for n, d in runs]
    scores = [d for n, d in runs]
    positive = [k for k, t in tasks.items() if not t["negative"]]
    negative = [k for k, t in tasks.items() if t["negative"]]
    require(len(set(names)) == len(names), "Cannot compare a product against itself")
    out = []
    for j, score in enumerate(scores):
        if b or label:
            require(
                score.keys() == tasks.keys() and all(x["status"] != "无效" for x in score.values()),
                "A comparison or export requires a complete run",
            )
        print(
            names[j],
            dict(collections.Counter(x["status"] for x in score.values())),
            stats(x["ms"] for x in score.values()),
        )
        if score.keys() == tasks.keys():
            print(
                "actions",
                sum(score[k]["status"] == "完成" for k in positive),
                "/",
                len(positive),
                "false activations",
                sum(score[k]["status"] == "误操作" for k in negative),
                "/",
                len(negative),
            )
            stages = [score[k].get("recognitionSteps", []) for k in positive]
            if any(stages):
                failed = [steps[len(score[k].get("steps", []))]["group"] for k, steps in zip(positive, stages)
                          if score[k]["status"] != "完成" and len(steps) > len(score[k].get("steps", []))]
                print("first missed step, literal correspondence", dict(collections.Counter(failed)))
    if b:
        same_geometry(*scores)
        same_observer(*scores)
        if any(name.startswith("Skydive ") for name in names):
            require({s["product"] for run in scores for s in run.values()} == {"sky", "siren"},
                    "A live comparison needs one observation per product")
            require(all(s["listenerBuild"] for run in scores for s in run.values()),
                    "A live comparison requires verified listeners for both products")
            require(len({s["rev"] for run in scores for s in run.values()}) == 1,
                    "Use the same signed workspace revision for both products")
        require(
            all(scores[0][k]["initial"] == scores[1][k]["initial"] for k in tasks),
            "Initial interface differs",
        )
        require(
            all(scores[0][k]["route"] == scores[1][k]["route"] for k in tasks),
            "Different audio device or sampling rate",
        )
        common = [k for k in tasks if all(k in d and d[k]["status"] == "完成" for d in scores)]
        clean = [k for k in common if all(strict_completion(d[k]) for d in scores)]
        print("layout", "checked" if all("geometry" in v for v in scores[0].values()) else "legacy",
              "after speech, verified path", [sum(strict_completion(d[k]) for k in positive) for d in scores],
              "paired times", [stats(d[k]["ms"] for k in clean) for d in scores],
              "first minus second", interval([scores[0][k]["ms"] - scores[1][k]["ms"] for k in clean], st.median))
        print(
            "paired",
            len(common),
            [stats(d[k]["ms"] for k in common) for d in scores],
            "faster",
            sum(scores[0][k]["ms"] < scores[1][k]["ms"] for k in common),
        )
        print("first minus second, point and 95% paired bootstrap interval")
        print(
            "success pp",
            interval(
                [
                    100 * ((scores[0][k]["status"] == "完成") - (scores[1][k]["status"] == "完成"))
                    for k in positive
                ],
                st.mean,
            ),
        )
        print(
            "median paired delta ms",
            interval([scores[0][k]["ms"] - scores[1][k]["ms"] for k in common], st.median),
        )
    for k in tasks:
        cols = [k, tasks[k]["kind"], tasks[k]["speaker"], " / ".join(tasks[k]["phrases"])]
        for d in scores:
            x = d.get(k, {})
            cols.extend(
                [
                    x.get("status", "未测"),
                    x.get("ms"),
                    x.get("signed"),
                    x.get("first"),
                    x.get("reason", ""),
                ]
            )
        out.append(cols)
        if os.getenv("ITEMS"):
            print(
                cols[0],
                cols[3],
                "/".join(
                    str(
                        d.get(k, {}).get("ms")
                        if d.get(k, {}).get("status") == "完成"
                        else d.get(k, {}).get("status", "-")
                    )
                    for d in scores
                ),
            )
    if label:
        path = root / "proof" / (safe(label) + ".csv")
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with path.open("w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(
                ["编号", "动作", "合成声线", "实际指令"]
                + [p + t for p in names for t in ("结果", "等待毫秒", "有符号毫秒", "首动毫秒", "差异")]
            )
            w.writerows(out)
        (root / "proof" / (label + ".json")).write_text(
            json.dumps(scores, ensure_ascii=False, indent=1)
        )
    return tasks, runs


if __name__ == "__main__":
    compare(*sys.argv[1:])
