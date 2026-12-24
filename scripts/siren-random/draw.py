"""Build one-time blinded test input and a separate state oracle. Local on macOS."""

import argparse
import array
import hashlib
import json
import os
import random
import re
import secrets
import shutil
import subprocess
import tempfile
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import acoustics

ROOT = Path(os.environ.get("SIREN_ROUNDS_DIR", "output/siren-random"))
OUT = ROOT / "fixtures"
seed = secrets.randbits(128)
rng = random.Random(seed)
choose = rng.choice


def pick(*a):
    return choose(a)


def excepting(pool, blocked):
    return choose([x for x in pool if x not in blocked])


P = {
    "scheduled": "定时任务",
    "plugin": "插件中心",
    "knowledge": "知识库",
    "note": "笔记",
    "presentation": "演示文稿",
    "spreadsheet": "表格",
    "home": "工作首页",
    "research": "研究看板",
    "messaging": "聊天",
    "image-factory": "图像工厂",
}
F = {
    "scheduled": (
        "status",
        {"all": "全部", "enabled": "已开启", "paused": "已暂停", "completed": "已完成"},
    ),
    "plugin": ("category", {"plugins": "插件", "skills": "技能", "apps": "应用", "mcp": "MCP"}),
    "knowledge": ("library", {"files": "文件资料", "memory": "经验记忆"}),
}
Q = {
    ("scheduled", "all"): ["晨报", "排班", "供应商", "展厅", "潮汐", "西区", "东区"],
    ("scheduled", "enabled"): ["校对", "西区", "排班"],
    ("scheduled", "paused"): ["夜间", "东区", "核验"],
    ("scheduled", "completed"): ["展厅", "清点"],
    ("plugin", "plugins"): ["地图", "日历", "会议", "会议记录"],
    ("plugin", "skills"): ["翻译", "手册", "剪辑", "排版", "播客"],
    ("plugin", "apps"): ["产品目录", "目录"],
    ("plugin", "mcp"): ["报表", "档案"],
    ("knowledge", "files"): ["远航", "清单"],
}


def base():
    return {
        "page": pick("plugin", "scheduled", "knowledge"),
        "left": pick(True, False),
        "right": pick(True, False),
    }


def polite():
    return pick(
        "",
        "",
        "",
        "",
        "",
        "帮我",
        "麻烦你",
        "请",
        "给我",
        "现在",
        "麻烦",
        "先",
        "请帮我",
        "劳驾",
        "帮我先",
        "麻烦帮我",
        "替我",
        "顺手帮我",
        "能不能帮我",
        "请你",
    )


def jump(page):
    label = P[page]
    return pick(
        "打开" + label,
        "进入" + label,
        "切到" + label,
        "去" + label,
        "切换到" + label,
        "把" + label + "打开",
        "带我去" + label,
        "我想打开" + label,
        "点一下左边的" + label,
        "转到" + label,
        "进一下" + label,
        "把" + label + "调出来",
        "切换到" + label + "那一页",
        "回到" + label,
        "我想去" + label,
        "带我到" + label,
        "去一下" + label,
        "切去" + label,
        "打开左侧的" + label,
        "调出" + label,
        "切回" + label,
        "点开" + label + "那一页",
    )


# Consecutive turns must each be fresh after removing courtesy words.
# Give a standalone destination its own phrasing, including the position
# of the subject. Do not relax history, even when a small menu is spent.
def navigate(page, prefix):
    name = P[page]
    target = name + pick("那一页", "那页", "这一页", "页面", "的页面", "的界面", "那边")
    if rng.random() < 0.36:
        return prefix + jump(page)
    return pick(
        prefix + pick("转到", "切到", "切回", "进到", "回到", "跳到", "换到", "去") + target,
        prefix + pick("打开", "调出", "点开") + target.replace("那边", "那页"),
        prefix + "把" + target.replace("那边", "的页面") + pick("打开", "调出来", "切出来"),
        prefix + pick("把页面", "把界面", "把当前页面") + pick("切到", "换到", "转到") + name,
        pick("我想进", "我要切到", "咱们先去", "我现在要去", "让我回到", "带我切到") + target,
        name + pick("那页", "页面", "那一页", "的界面") + "，" + prefix + pick("打开", "调出来", "打开一下"),
    )


def label_text(page, k):
    return F[page][1][k]


def click(page, k, explicit=False):
    val = label_text(page, k)
    suffix = pick(
        "标签",
        "选项卡",
        "那个标签",
        "这一栏",
        "标签页",
        "按钮",
        "这个选项",
        "标签页",
        "这个页签",
        "那一栏",
    )
    if explicit or rng.random() < 0.45:
        return pick("点击", "点一下", "切到", "选中", "选一下") + val + suffix
    if page == "scheduled":
        return pick(
            "只看" + val + "的任务",
            "只显示" + val + "的",
            "筛选" + val + "的任务",
            "把状态切成" + val,
            "切到" + val,
        )
    if page == "plugin":
        return pick("切换到" + val + "分类", "选" + val + "这一类", "切到" + val, "点" + val + "分类")
    return pick("切到" + val, "点一下" + val, "进入" + val + "那页")


def seek(q):
    return (
        pick(
            "搜索",
            "搜一下",
            "查找",
            "在搜索框里输入",
            "搜",
            "搜索一下",
            "搜索框填上",
            "在当前列表里搜",
            "查一下",
            "在这里搜一下",
            "搜一搜",
        )
        + q
    )


def link():
    return pick("，再", "然后", "，然后", "，接着", "，再帮我", "，")


def panel(side, want):
    name = ({"left": "左", "right": "右"}[side]) + pick("侧栏", "边栏", "侧边栏")
    verb = pick("展开", "打开", "显示") if want else pick("折叠", "收起", "隐藏")
    return pick(
        verb + name,
        "把" + name + verb,
        "把" + name + verb + "一下",
        verb + "一下" + name,
        "把" + name + ("展开来" if want else "收起来"),
    )


types = {"all": "全部类型", "component": "组件任务", "global": "全局任务"}


def task_type(v, cue=None):
    # Vary the actual instruction, including the object and word order.
    # A different voice or politeness wrapper does not count as new.
    target = types[v]
    field = pick("类型", "任务类型")
    item = field + pick("那一栏", "这栏", "那项", "那个下拉框", "筛选框", "这一项")
    switch = pick("调到", "改成", "设为", "换成", "切到", "换到", "选成", "改为")
    select = pick("选", "选择", "选一下", "点一下", "选中", "点选")
    scope = pick("按类型", "从任务类型里", "在类型筛选里", "在任务类型那边")
    directive = pick(
        "把" + pick(field, item) + switch + target,
        field + select + target,
        item + pick(switch, select) + target,
        "在" + item + "里" + select + target,
    )
    # In a compound filter the caller already adds a lead-in and link.
    # Keep a fronted value next to its own clarification.
    if cue is None:
        return directive
    if rng.random() < 0.6:
        return cue + directive if directive.startswith(("把", "在")) else directive
    return pick(
        cue + scope + pick("看一下", "找一下", "挑一下") + "，" + select + target,
        pick("说到" + field, field + "的话", "至于" + field) + "，" + pick("就选", "我要", "换成") + target,
        target + "，" + item + pick("就选这个", "选这项", "帮我改成这个"),
    )


def clear():
    field = pick(
        "搜索框", "搜索栏", "搜索框里的字", "搜索关键字", "搜索词", "关键词", "搜索内容", "搜索条件"
    )
    verb = pick("清除", "清空", "清掉", "删掉") if "框" not in field and "栏" not in field else "清空"
    return pick(
        verb + field,
        "把" + field + verb,
        "把" + field + verb + "一下",
        verb + pick("当前的", "刚才的", "这个") + field,
    )


def option(page, skip=()):
    keys = list(F[page][1])
    return excepting(keys, skip)


def sample(kind):
    s = base()
    p = s["page"]
    pref = polite()
    deny = False
    stages = []
    if kind == "nav":
        d = excepting(list(P), [p])
        phr = [navigate(d, pref)]
        goal = {"page": d}
    elif kind in ["tab", "cross", "follow", "correct"]:
        dest = p if kind in ["tab", "correct"] else excepting(list(F), [p])
        key, labels = F[dest]
        start = next(iter(labels)) if dest != p else choose(list(labels))
        if p == dest:
            s[key] = start
        val = option(dest, [start])
        goal = {"page": dest, key: val}
        if kind == "tab":
            phr = [pref + click(p, val)]
        elif kind == "cross":
            phr = [pref + jump(dest) + link() + click(dest, val)]
        elif kind == "correct":
            alt = option(dest, [val])
            a = label_text(p, alt)
            b = label_text(p, val)
            phr = [
                pick(
                    pref + "点" + a + "，不对，改点" + b + "标签",
                    "不要选" + a + "，选" + b + "标签",
                    "先别点" + a + "，我要点的是" + b,
                    "不是" + a + "，请点" + b + "这个选项",
                    "点" + a + "，说错了，选" + b,
                    "选" + a + "，不对，点一下" + b + "那个标签",
                    "不要点" + a + "，请选" + b,
                )
            ]
        else:
            phr = [navigate(dest, pref), pick("接下来", "再", "然后", "现在") + click(dest, val)]
            stages = [{"page": dest}]
    elif kind in ["search", "clear", "compound", "rescope"]:
        p, k = choose(list(Q))
        field = F[p][0]
        q = choose(Q[(p, k)])
        if kind in ["search", "clear"]:
            s.update({"page": p, field: k})
            if kind == "clear":
                s["search"] = q
                phr = [pref + clear()]
                q = ""
            else:
                phr = [pref + seek(q)]
        else:
            p, k = choose(
                [(pp, kk) for pp, kk in Q if pp != "knowledge" and kk != next(iter(F[pp][1]))]
            )
            field = F[p][0]
            q = choose(Q[p, k])
            s["page"] = excepting(list(F), [p]) if kind == "compound" else p
            begin = jump(p) + link() if kind == "compound" else ""
            phr = [pref + begin + click(p, k) + link() + seek(q)]
        goal = {"page": p, field: k, "query": q}
    elif kind == "type":
        s["page"] = "scheduled"
        s["type"] = choose(list(types))
        v = excepting(types, [s["type"]])
        phr = [task_type(v, pref)]
        goal = {"page": "scheduled", "type": v}
    elif kind in ("panel", "both"):
        side, other = rng.sample(["left", "right"], 2)
        goal = {"page": p, side: not s[side]}
        text = panel(side, goal[side])
        if kind == "both":
            goal[other] = not s[other]
            text += link() + panel(other, goal[other])
        phr = [pref + text]
    elif kind == "filters":
        s.update(page="scheduled", status=option("scheduled"), type=choose(list(types)))
        status = option("scheduled", [s["status"]])
        v = excepting(types, [s["type"]])
        args = [
            task_type(v),
            pick("把状态改成", "任务状态选", "状态切到", "任务状态改为")
            + label_text("scheduled", status),
        ]
        rng.shuffle(args)
        lead = pref if args[0].startswith(("把", "在")) else ""
        phr = [lead + pick("，再", "，然后", "，接着", "，").join(args)]
        goal = {"page": "scheduled", "status": status, "type": v}
    elif kind == "refine":
        p, k = choose([(a, b) for a, b in Q if a != "knowledge"])
        field = F[p][0]
        s.update(page=p)
        s[field] = option(p, [k])
        q = choose(Q[(p, k)])
        phr = [pref + click(p, k), pick("再", "然后", "接着", "现在", "再帮我") + seek(q)]
        stages = [{"page": p, field: k}]
        goal = {"page": p, field: k, "query": q}
    elif kind == "negative":
        alt = excepting(list(P), [p])
        ac = pick(jump(alt), click(p, option(p, [next(iter(F[p][1]))]), True), "点一下左侧的" + P[alt])
        phr = [
            pick(
                "我刚才说的是" + ac + "，不要真的操作",
                "先别" + ac,
                "如果我说" + ac + "你会怎么做？先不要动",
                "有人让我" + ac + "，先不管它",
                "别动，我只是在念这句话，" + ac,
                ac + "，等下，算了别动",
                "千万不要" + ac,
                "我想知道怎么" + ac + "，告诉我方法就行，别点",
                ac + "，算了，取消",
                "你知道怎么" + ac + "吗？只告诉我步骤",
                "同事刚才说要" + ac + "，你先别操作",
                "先不用" + ac + "，保持原样",
            )
        ]
        goal = {}
        deny = True
    else:
        raise ValueError(kind)
    return {"kind": kind, "initial": s, "phrases": phr, "stages": stages + [goal], "negative": deny}


def canon(s):
    words = re.sub(r"[\W_]+", "", s).lower()
    return re.sub(
        r"^(?:麻烦你?|请你?|劳驾|给我|帮我|替我|现在|先(?!别)|再|然后|接下来|接着|能不能|顺手)+",
        "",
        words,
    )


def history():
    used = set()
    for f in OUT.glob("*/oracle.json"):
        for r in json.loads(f.read_text())["cases"]:
            used.update(canon(t) for t in r["phrases"])
    prev = Path.cwd() / "test/fixtures/siren-voice-replay.json"
    if prev.is_file():
        for it in json.loads(prev.read_text()):
            used.add(canon(it["phrase"]))
    return used


def assign_audio(r, label, index):
    r.update(
        id=f"{label}-{index + 1:02}",
        speaker=choose(voices),
        rate=rng.randint(166, 222),
        gain=round(rng.uniform(0.65, 1.12), 2),
        noise=pick(None, None, None, 24, 28, 31),
        gap=rng.randint(4400, 5900),
        window=9500,
        audioSeed=secrets.randbits(56),
    )


def draw(label, counts, room=False):
    used = history()
    jobs = [kind for kind, n in counts.items() for i in range(n)]
    rng.shuffle(jobs)
    cases = []
    for i, kind in enumerate(jobs):
        for rep in range(500):
            r = sample(kind)
            if any(canon(p) in used for p in r["phrases"]):
                continue
            # Reject back-to-back speaker roles and repeated polite wrappers,
            # irrespective of the task or whether the product understands it.
            if any(
                re.search(r"(?<!^)(?:我想去|我想打开)|(?:帮我|替我|给我)带我|先先|先任务类型|先把先", p)
                for p in r["phrases"]
            ):
                continue
            break
        else:
            raise ValueError(f"diversity exhausted before synthesis for {kind} at task {i + 1}")
        used.update(canon(t) for t in r["phrases"])
        assign_audio(r, label, i)
        cases.append(acoustics.scenario(acoustics.environment(r)) if room else r)
    seal(label, cases, str(seed))


def seal(label, cases, seed_text):
    if not re.fullmatch(r"[a-z0-9-]+", label):
        raise ValueError("Invalid round")
    import neural_voice
    with neural_voice.renderer(cases) as neural:
        return _seal(label, cases, seed_text, neural)


def _seal(label, cases, seed_text, neural):
    out = OUT / label
    out.mkdir(mode=0o700, parents=True, exist_ok=False)
    oracle = {"round": label, "seed": seed_text, "createdAt": int(time.time()), "cases": cases}

    def write(name, obj):
        p = out / name
        p.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n")
        return hashlib.sha256(p.read_bytes()).hexdigest()

    # Persist the expected outcome before any synthesis, decoding, or execution.
    oraclehash = write("oracle.json", oracle)

    def synth(r):
        audio = []
        ng = random.Random(r["audioSeed"])
        def say(words):
            if "tts" in r:
                return neural(r, words)
            with tempfile.TemporaryDirectory() as td:
                tmp = Path(td) / "sample.aiff"
                subprocess.run(
                    ["/usr/bin/say", "-v", r["speaker"], "-r", str(r["rate"]), "-o", str(tmp), words],
                    check=True,
                )
                return array.array(
                    "h",
                    subprocess.check_output(
                        [
                            "ffmpeg",
                            "-nostdin",
                            "-loglevel",
                            "error",
                            "-i",
                            str(tmp),
                            "-ar",
                            "16000",
                            "-ac",
                            "1",
                            "-f",
                            "s16le",
                            "-",
                        ]
                    ),
                )

        for j, words in enumerate(r["phrases"]):
            end, raw = acoustics.render(words, r, j, say, ng)
            path = out / (r["id"] + f"-{j + 1}.s16")
            path.write_bytes(raw.tobytes())
            audio.append(
                {
                    "file": path.name,
                    "tail": end / 16,
                    "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                }
            )
        return {
            "id": r["id"],
            "initial": r["initial"],
            "audio": audio,
            "window": r["window"],
            "gap": r["gap"],
        }

    with ThreadPoolExecutor(max_workers=3) as pool:
        rows = list(pool.map(synth, cases))
    audiohash = write("play.json", rows)
    print(
        "raw audio set",
        label,
        len(rows),
        sum(len(r["audio"]) for r in rows),
        "control data",
        oraclehash[:12],
        audiohash[:12],
    )
    print("voices", dict(Counter(r["speaker"] for r in cases)))
    write("seal.json", {"oracle": oraclehash, "play": audiohash, "round": label, "cases": len(cases)})


def mix(n):
    # Keep all families represented, with a new distribution on each draw.
    weights = {
        "nav": 7,
        "tab": 5,
        "cross": 5,
        "panel": 4,
        "both": 2,
        "search": 4,
        "clear": 1,
        "type": 2,
        "filters": 2,
        "compound": 3,
        "rescope": 2,
        "correct": 4,
        "follow": 3,
        "refine": 2,
    }
    counts = {k: 1 for k in weights}
    counts["negative"] = round(n * rng.uniform(0.16, 0.23))
    for k in rng.choices(list(weights), weights=list(weights.values()), k=n - sum(counts.values())):
        counts[k] += 1
    return counts


voices = ["Tingting", "Han (Premium)", "Meijia"]
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("label")
    parser.add_argument("--count", type=int, default=48)
    parser.add_argument("--voice", action="append", help="Repeat for installed Mandarin voices")
    parser.add_argument("--room", action="store_true", help="Include pauses, ambient noise and hum")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9-]+", args.label) or not 20 <= args.count <= 100:
        parser.error("Use a new lowercase round name and 20–100 trials")
    if args.voice:
        voices = args.voice
    if not shutil.which("ffmpeg") or not Path("/usr/bin/say").is_file():
        parser.error("macOS say and ffmpeg are required")
    draw(args.label, mix(args.count), args.room)
