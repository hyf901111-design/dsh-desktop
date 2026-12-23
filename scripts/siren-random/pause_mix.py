"""Draw a fresh, blinded mix of pauses with different meanings on the same work surfaces."""

import argparse
import re

import acoustics
import draw
import stories
from draw import F, P, choose, excepting, pick, rng


def selector():
    start = draw.base()
    page = start["page"]
    field, options = F[page]
    current = choose(list(options))
    start[field] = current
    choice = excepting(options, [current])
    return start, {"page": page, field: choice}, draw.click(page, choice, True)


def edit(kind):
    if kind == "value":
        task = stories.table(kind)
        start, goal = task["initial"], task["stages"][0]
        col, row = next(key for key in goal if key != "page")
        address = start["A" + row] + pick("", "这一行", "那行") + "的" + start[col + "1"]
        return start, goal, pick("把", "帮我把", "请把", "将") + address + pick("改成", "设为", "改为") + str(goal[col + row])
    task = stories.canvas(kind)
    start, goal = task["initial"], task["stages"][0]
    key = next(k for k in goal if k != "page")
    target = key[0]
    card = "当前卡片" if target == start["selected"] else dict(a="左上", b="右上", c="左下", d="右下")[target] + "那张卡片"
    dimensions = []
    for key, value in goal.items():
        if key == "page":
            continue
        label = "宽度" if key.endswith("_width") else "高度"
        dimensions.append(label + pick("改为", "调到", "设成", "改成") + str(value) + pick("", "像素"))
    return start, goal, pick("把", "请把", "帮我把", "") + card + "的" + "，".join(dimensions)


def action(kind):
    if kind in ("value", "resize", "size"):
        return edit(kind)
    if kind == "tab":
        return selector()
    start = draw.base()
    if kind == "nav":
        dest = excepting(P, [start["page"]])
        return start, {"page": dest}, draw.jump(dest)
    if kind == "panel":
        side = pick("left", "right")
        return start, {"page": start["page"], side: not start[side]}, draw.panel(side, not start[side])
    raise ValueError(kind)


def clauses(role):
    if role == "correct":
        start, goal, command = selector()
        page = start["page"]
        field, labels = F[page]
        wrong = excepting(labels, [goal[field]])
        first = pick("", "先", "帮我", "请") + pick("点", "选", "切到") + labels[wrong] + pick("", "标签", "这一栏")
        return start, goal, role, first, pick("不对，", "说错了，", "我说反了，", "刚才那个说错了，") + command
    if role == "size":
        start, goal, command = action(role)
        first, last = command.split("，")
        return start, goal, role, first, pick("", "再把", "然后把", "同时把") + last
    if role == "filters":
        start = dict(draw.base(), page="scheduled", type=choose(list(draw.types)), status=draw.option("scheduled"))
        goal = dict(page="scheduled", type=excepting(draw.types, [start["type"]]),
                    status=draw.option("scheduled", [start["status"]]))
        parts = []
        for field, name, values in (("type", "类型", draw.types), ("status", "状态", F["scheduled"][1])):
            parts.append(pick("", "任务") + name + pick("", "直接", "就", "先") +
                         pick("选", "改成", "设为", "换成", "调整到") + values[goal[field]])
        rng.shuffle(parts)
        return start, goal, role, pick("", "帮我把", "麻烦把", "把") + parts[0], pick("", "然后", "再把") + parts[1]
    kind = pick("nav", "panel", "tab", "tab", "resize", "value")
    start, goal, command = action(kind)
    if role == "quote":
        first = pick("先别动", "不要执行", "不用操作", "只是举个例子", "不用真的做") + "，" + pick(
            "我念一下原话", "我只是在读这句话", "下面是别人说的", "我就是照着念", "我现在读个例子")
        return start, {}, "negative", first, command
    if role == "cancel":
        return start, {}, "negative", command, pick("等等，取消", "算了别改了", "先别动", "算了不用了",
                                                 "我说错了，别执行", "别做了", "取消，保持原样")
    if role == "do":
        return start, goal, kind, pick("嗯", "麻烦一下", "我想好了", "好", "现在", "来吧", "接下来"), command
    raise ValueError(role)


def generate(label, count):
    if not re.fullmatch(r"[a-z0-9-]+", label) or not 24 <= count <= 100:
        raise ValueError("Use a new lowercase round name and 24–100 trials")
    used = draw.history()
    weights = {"quote": 3, "cancel": 3, "do": 4, "correct": 3, "filters": 2, "size": 2}
    jobs = list(weights) * 2 + rng.choices(list(weights), weights=list(weights.values()), k=count - 2 * len(weights))
    rng.shuffle(jobs)
    cases = []
    for i, role in enumerate(jobs):
        for _ in range(500):
            start, goal, kind, first, last = clauses(role)
            text = first + "，" + last
            token = draw.canon(text)
            if token not in used:
                break
        else:
            raise ValueError("Could not draw a new utterance")
        used.add(token)
        case = dict(kind=kind, pauseIntent=role, initial=start, stages=[goal], phrases=[text], negative=not goal)
        draw.assign_audio(case, label, i)
        case = acoustics.environment(case)
        # Cut only at the intended boundary. Use the same range for cancellations
        # and positive instructions so pause length cannot identify the answer.
        case["acoustics"]["clips"] = [dict(cut=[len(first), len(first) + 1], pause=rng.randrange(160, 581, 20),
                                          lead=rng.randrange(300, 621, 20) if case["noise"] else 0)]
        cases.append(case)
    return cases


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("label")
    parser.add_argument("--count", type=int, default=52)
    args = parser.parse_args()
    draw.seal(args.label, generate(args.label, args.count), str(draw.seed))
