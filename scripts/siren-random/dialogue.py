"""Draw independent 2–4 turn conversations. Use stories.py to write, review and seal."""

import argparse
import hashlib
import json
import re

import acoustics
import draw
import stories
from draw import F, P, Q, choose, excepting, pick, rng


SPEAKERS = (*draw.voices, "Flo (中文（中国大陆）)", "Reed (中文（中国大陆）)", "Sandy (中文（台湾）)")


def search_session():
    page, value = choose(list(Q))
    field, options = F[page]
    start = {**draw.base(), "page": page}
    steps = []
    if pick(True, False):
        start["page"] = excepting(F, [page])
        steps.append({"page": page})
        active = next(iter(options))
    else:
        active = start[field] = draw.option(page, [value])
    if active != value:
        steps.append({"page": page, field: value})
    # Intentional empty-result searches must still update the input literally.
    subject = pick("展会", "新品", "华北", "三月", "年度", "开业", "雨季", "秋季", "海边", "西南", "春季")
    document = pick("报告", "巡检", "回访", "方案", "展览", "书单", "样品", "计划", "简报", "预算")
    terms = [choose(Q[page, value]), subject + document]
    rng.shuffle(terms)
    steps.append({"page": page, "query": terms[0]})
    if len(steps) < 4 and pick(True, True, False):
        steps.append({"page": page, "query": terms[1]})
    if len(steps) < 4 and pick(True, False):
        steps.append({"page": page, "query": ""})
    goals = []
    for step in steps:
        goals.append(stories.describe(start["page"] if not goals else page, step))
    return {
        "initial": start, "stages": steps, "intent": goals, "kind": "dialogue", "negative": False,
        "style": pick("像催熟悉的人帮忙", "自然随口说，想一点说一点", "简洁，带一点口头语", "礼貌商量"),
    }


def edit_session(board):
    case = stories.canvas("resize") if board else stories.table(pick("adjust", "value"))
    start = case["initial"]
    first, = (k for k in case["stages"][0] if k != "page")
    if board:
        # Specify the object again. Neither test arm may rely on the first
        # action having implicitly moved the selection.
        card, field = excepting(
            [(c, f) for c in "abcd" for f in ("width", "height")], [tuple(first.split("_"))]
        )
        key = card + "_" + field
        axis, values = ("宽度", range(270, 410, 5)) if field == "width" else ("高度", range(175, 275, 5))
        position = dict(zip("abcd", ("左上", "右上", "左下", "右下"), strict=True))[card]
        name = pick(position, start[card + "_title"])
        target = f"「{name}」这张卡片的{axis}"
    else:
        key = excepting([c + r for c in "BCD" for r in "2345"], [first])
        values = range(16, 480)
        target = f"「{start['A' + key[1]]}」的「{start[key[0] + '1']}」"
    new_value = excepting(values, [start[key], case["stages"][0][first]])
    case["kind"] = "layout" if board else "ledger"
    case["stages"].append({"page": start["page"], key: new_value})
    case["intent"].append(f"{target}改成「{new_value}」" + ("像素" if board else ""))
    if pick(True, True, True, False):
        case["stages"].append({"page": start["page"], key: start[key]})
        case["intent"].append("只撤销最近一步，之前的操作保留，不提数值")
    return case


def discussion():
    start = draw.base()
    page = start["page"]
    field, options = F[page]
    start[field] = draw.option(page)
    goals = [
        f"在讨论是否前往「{P[excepting(P, [page])]}」，明确拒绝现在执行",
        f"只是在转述切换到「{options[draw.option(page, [start[field]])]}」的建议，明确要求别动界面",
    ]
    if pick(True, False):
        side = pick("left", "right")
        change = stories.describe(page, {"page": page, side: not start[side]})
        goals.append(f"只咨询怎样{change}，明确不要代为操作")
    rng.shuffle(goals)
    return {
        "initial": start, "stages": [{} for _ in goals], "intent": goals, "kind": "discussion",
        "negative": True, "style": pick("工作中闲聊", "顺嘴提到", "先说明顾虑，表达清楚"),
    }


def inquiry():
    page, active = choose(list(Q))
    field, options = F[page]
    start = {**draw.base(), "page": page, field: active}
    tab = options[pick(active, draw.option(page, [active]))]
    term = choose(Q[page, active])
    questions = [
        f"问当前列表里有没有名字带「{term}」的条目，只需回答是否存在",
        f"问「{tab}」是不是现在选中的选项",
    ]
    if pick(True, False):
        side = pick("左侧", "右侧")
        questions.append(f"问{side}面板目前是打开还是收起")
    rng.shuffle(questions)
    return {
        "initial": start, "stages": [{} for _ in questions], "intent": questions,
        "kind": "inquiry", "negative": True, "style": pick("随口问问", "有些不确定", "礼貌地问"),
    }


def create(label, count, *, inquiries=False, kokoro=False):
    if not 12 <= count <= 60:
        raise ValueError("Draw 12–60 conversations")
    negative = round(count / 6)
    ask = negative // 2 if inquiries else 0
    jobs = ["inquiry"] * ask + ["discussion"] * (negative - ask) + ["layout", "ledger"] * round(count / 5)
    jobs += ["dialogue"] * (count - len(jobs))
    rng.shuffle(jobs)
    # Randomize the speakers independently from the mix of goals. Keep the
    # same voice, room, speed, live connection and UI throughout each task.
    if kokoro:
        import neural_voice
        voices = neural_voice.sample(rng, count)
    else:
        voices = list(SPEAKERS) * (count // len(SPEAKERS)) + rng.sample(SPEAKERS, count % len(SPEAKERS))
        rng.shuffle(voices)
    cases = []
    for i, (kind, voice) in enumerate(zip(jobs, voices, strict=True)):
        if kind == "inquiry":
            case = inquiry()
        elif kind == "discussion":
            case = discussion()
        elif kind == "dialogue":
            case = search_session()
        else:
            case = edit_session(kind == "layout")
        draw.assign_audio(case, label, i)
        case.update(neural_voice.describe(voice, case["rate"]) if kokoro else {"speaker": voice})
        case["gap"] = rng.randint(1800, 3600)
        cases.append(acoustics.environment(case))
    return {"round": label, "seed": str(draw.seed), "cases": cases}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("label")
    p.add_argument("--count", type=int, default=24)
    p.add_argument("--inquiries", action="store_true", help="Use read-only questions for half the no-action conversations")
    p.add_argument("--kokoro", action="store_true", help="Draw distinct Mandarin speakers from local Kokoro v1.1")
    args = p.parse_args()
    if not re.fullmatch(r"[a-z0-9-]+", args.label) or (draw.OUT / args.label).exists():
        p.error("Use a new round name")
    deck = create(args.label, args.count, inquiries=args.inquiries, kokoro=args.kokoro)
    folder = draw.ROOT / "drafts" / args.label
    folder.mkdir(mode=0o700, parents=True, exist_ok=False)
    agenda = folder / "goals.json"
    agenda.write_text(json.dumps(deck, ensure_ascii=False, indent=1) + "\n")
    digest = hashlib.sha256(agenda.read_bytes()).hexdigest()
    (folder / "goals.sha256").write_text(digest)
    print("Drawn", len(deck["cases"]), "turns", sum(len(c["intent"]) for c in deck["cases"]), digest)


if __name__ == "__main__":
    main()
