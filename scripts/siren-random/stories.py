"""Draw goals first. An independent local writer gets no sample requests or ASR output."""

import argparse
import hashlib
import json
import os
import re
from pathlib import Path

import acoustics
import draw
from draw import F, P, Q, choose, pick, rng, types


def change_of_mind(page, target):
    field, values = F[page]
    previous = draw.option(page, [target[field]])
    return f"同一句里明确否定或纠正原选项「{values[previous]}」，最后肯定选择「{values[target[field]]}」"


def describe(page, target):
    dest = target["page"]
    needs = [] if dest == page else [f"前往「{P[dest]}」"]
    for field, value in target.items():
        if field == "page":
            continue
        if field in ("left", "right"):
            side = "左" if field == "left" else "右"
            needs.append(("展开" if value else "收起") + side + "侧边栏")
        elif field == "query":
            needs.append(f"在列表里搜索「{value}」" if value else "只清除搜索框里的字")
        elif field == "type":
            needs.append(f"把类型筛选设为「{types[value]}」")
        else:
            name = {"category": "分类", "status": "状态筛选", "library": "标签"}[field]
            needs.append(f"在{name}中选「{F[dest][1][value]}」")
    return "，".join(needs)


def walk():
    # Random three-turn journeys in the same live capture. No hidden state
    # reset between turns. Switch UI modes, then refine, revise or clear.
    page, value = choose([(p, k) for p, k in Q if p != "knowledge" and k != next(iter(F[p][1]))])
    field = F[page][0]
    key = choose(Q[page, value])
    if rng.random() < 0.5:
        start = {**draw.base(), "page": draw.excepting(F, [page])}
        stages = [{"page": page}, {"page": page, field: value}, {"page": page, "query": key}]
    else:
        start = {**draw.base(), "page": page, field: draw.option(page, [value])}
        stages = [{"page": page, field: value}, {"page": page, "query": key}, {"page": page, "query": ""}]
    return {"initial": start, "stages": stages, "kind": "journey", "negative": False}


def scenario(kind):
    r = walk() if kind == "journey" else draw.sample(kind)
    r.pop("phrases", None)
    start = r["initial"]
    page = start["page"]
    goals = []
    if kind == "negative":
        label = P[draw.excepting(P, [page])]
        goals.append(
            f"提及「{label}」，"
            + pick(
                "明确拒绝切换页面",
                "只引用别人的操作要求，自己要求保持界面原样",
                "只咨询怎么操作，同时明确不要执行",
                "先要求前往然后立即改口取消，整句不应有操作",
            )
        )
    elif kind == "correct":
        goals.append(change_of_mind(page, r["stages"][0]))
    else:
        if kind == "search" and rng.random() < 0.5:
            # A legitimate literal need not already have a match on screen.
            r["stages"][0]["query"] = pick("海岛", "冬季", "亚洲", "深蓝", "上海", "远程") + pick(
                "年报", "预算", "运营", "课程", "画展", "数据", "花园", "清单", "项目"
            )
        for target in r["stages"]:
            goals.append(describe(page, target))
            page = target["page"]
    r["intent"] = goals
    r["style"] = pick(
        "很随意，句尾带语气词",
        "直截了当",
        "像同事之间请人帮忙",
        "用口头语开头",
        "简短自然",
        "稍微有点犹豫但意图明确",
        "语序灵活，先说对象",
        "一边工作一边吩咐",
        "着急切换手头的工作，省略客套话",
        "平常聊天的用词，夹一点自然停顿",
        "先说要看到的东西，再说明做法",
        "请熟悉的搭档帮个小忙，不用书面语",
    )
    return r


# The renderer owns geometry. Draw fresh data independently of the
# command, including non-target cards whose values must not change.
def fresh_cards():
    nouns = "渠道 年度 库存 物流 采购 销售 售后 会员 退货 订单 活动 商品 门店 成本 收入 运营".split()
    suffixes = "趋势 概况 分析 预算 曲线 进展 记录 报告 汇总 明细 统计 计划".split()
    titles = rng.sample([a + b for a in nouns for b in suffixes], 4)
    return {
        key: (corner, titles[i], choose(range(270, 400, 5)), choose(range(180, 265, 5)))
        for i, (key, corner) in enumerate(zip("abcd", ("左上", "右上", "左下", "右下"), strict=True))
    }


def canvas(kind):
    cards = fresh_cards()
    target = choose(list(cards))
    selected = choose([target, target, choose(list(cards))])
    position, title, _, _ = cards[target]
    name = pick("「" + position + "」的卡片", "名叫「" + title + "」的卡片")
    if selected == target and rng.random() < 0.55:
        name = "现在选中的卡片"
    initial = {
        "page": "research",
        "left": pick(True, False),
        "right": pick(True, False),
        "board": True,
        "selected": selected,
    }
    for key, (_, heading, w, h) in cards.items():
        initial.update({key + "_title": heading, key + "_width": w, key + "_height": h})
    goals = {"page": "research"}
    undo = {"page": "research"}
    if kind == "rename":
        prefix = pick("春季", "酒店", "复购", "订单", "商品", "门店", "销售", "产品", "周末", "会员")
        text = draw.excepting(
            [prefix + noun for noun in "分析 明细 趋势 预估 报告 概览 统计 记录 进展 进度".split()],
            [card[1] for card in cards.values()],
        )
        goals[target + "_title"] = text
        request = f"只修改{name}的标题，新标题逐字为「{text}」"
    else:
        fields = ["width", "height"] if kind == "size" else [pick("width", "height")]
        rng.shuffle(fields)
        description = []
        for field in fields:
            key = target + "_" + field
            axis, values = (
                ("宽度", range(270, 410, 5)) if field == "width" else ("高度", range(175, 275, 5))
            )
            num = draw.excepting(values, [initial[key]])
            goals[key] = num
            undo[key] = initial[key]
            description.append(f"{axis}改为「{num}」像素")
        request = name + "的" + "、".join(description)
    negative = kind == "untouched"
    stages, intent = [goals], [request]
    if kind == "undo":
        stages.append(undo)
        intent.append("只撤销刚刚的这一步编辑，不说具体的数值")
    if negative:
        stages = [{}]
        intent = ["只是假设" + request + "，明确告诉助手不要执行"]
    return {
        "kind": kind,
        "initial": initial,
        "intent": intent,
        "stages": stages,
        "negative": negative,
        "style": pick("简洁直接", "很随意", "像跟同事说话", "自然口语，带语气词"),
    }


def table(kind):
    # The speech generator receives names, never the target coordinates.
    # The scoring side checks all 20 displayed cells against the saved book.
    shops = rng.sample("滨江 西湖 东门 南山 星海 西城 新港 桃源 清河 浦东 马场 东湖 海滨 松林 白沙 机场".split(), 4)
    columns = rng.sample("库存 订单量 退货量 销量 发货量 客流量 进货量 预订量 到货量 访问量".split(), 3)
    initial = {
        "page": "spreadsheet", "grid": True, "left": pick(False, True), "right": pick(False, True),
        "A1": "门店",
    }
    for i, shop in enumerate(shops, 2):
        initial["A" + str(i)] = shop
    for letter, col in zip("BCD", columns, strict=True):
        initial[letter + "1"] = col
        for row in range(2, 6):
            initial[letter + str(row)] = rng.randint(24, 365)
    coords = [(x, y) for x in "BCD" for y in "2345"]
    x, y = choose(coords)
    label = "「" + initial["A" + y] + "」的「" + initial[x + "1"] + "」"
    goal = {"page": "spreadsheet"}
    if kind == "heading":
        old = initial[x + "1"]
        new = pick("每周", "当日", "预计", "目标", "实际", "月度", "累计") + old
        goal[x + "1"] = new
        intent = f"只给列名「{old}」换名字，新表头是「{new}」，不提及数据"
    elif kind == "adjust":
        delta = rng.randint(2, 21)
        sign = choose([-1, 1])
        goal[x + y] = initial[x + y] + sign * delta
        intent = label + ("增加" if sign > 0 else "减少") + f"「{delta}」，只说增减量"
    elif kind == "several":
        column = initial[x + "1"]
        u, v = rng.sample("2345", 2)
        old_numbers = [initial[x + u], initial[x + v]]
        numbers = rng.sample([n for n in range(31, 310) if n not in old_numbers], 2)
        goal[x + u], goal[x + v] = numbers
        intent = (
            f"在「{column}」这一列同时修改两项，"
            f"「{initial['A' + u]}」改为「{numbers[0]}」，「{initial['A' + v]}」改为「{numbers[1]}」"
        )
    else:
        value = draw.excepting(range(16, 480), [initial[x + y]])
        goal[x + y] = value
        intent = label + f"的数值改成「{value}」"
    negative = kind == "noedit"
    if negative:
        intent = pick("只是假设", "转述别人的建议，") + intent + "，明确不要修改表格"
    stages, intents = ([{}] if negative else [goal]), [intent]
    if kind == "restore":
        stages.append({"page": "spreadsheet", x + y: initial[x + y]})
        intents.append("撤销刚对表格做的那一次修改，别提数值")
    return {
        "initial": initial, "kind": kind, "stages": stages, "intent": intents, "negative": negative,
        "style": pick("简短催促", "客气地请人帮忙", "边看表边说", "口语化，带语气词", "先说对象"),
    }


def create(label, count, boards=0, sheets=0, room=False, *, neural_count=0):
    if not 25 <= count <= 100:
        raise ValueError("Use 25–100 cases")
    if not 0 <= neural_count <= min(count, 90):
        raise ValueError("Cannot draw more than 90 different Mandarin voices or more voices than cases")
    if (boards and boards < 5) or (sheets and sheets < 6) or count - boards - sheets < 25:
        raise ValueError("Allow 25 list tasks plus at least 5 canvas or 6 table tasks when requested")
    mix = draw.mix(count - boards - sheets - 3)
    mix["journey"] = 3
    board_types = ["resize", "size", "rename", "undo", "untouched"]
    if boards:
        mix.update({k: 1 for k in board_types})
        for kind in rng.choices(board_types, weights=[4, 3, 2, 2, 2], k=boards - len(board_types)):
            mix[kind] += 1
    sheet_types = ["value", "heading", "adjust", "several", "restore", "noedit"]
    if sheets:
        mix.update({k: 1 for k in sheet_types})
        for kind in rng.choices(sheet_types, weights=[5, 2, 3, 2, 1, 3], k=sheets - len(sheet_types)):
            mix[kind] += 1
    jobs = [k for k, n in mix.items() for _ in range(n)]
    rng.shuffle(jobs)
    cases = []
    for i, kind in enumerate(jobs):
        make = canvas if kind in board_types else table if kind in sheet_types else scenario
        r = make(kind)
        draw.assign_audio(r, label, i)
        cases.append(acoustics.environment(r) if room else r)
    # Freeze speakers at the draw step, before the writer or recognizer
    # has seen any wording. A dialogue keeps one voice across all turns.
    if neural_count:
        import neural_voice
        speakers = neural_voice.sample(rng, neural_count)
        for case, sid in zip(rng.sample(cases, neural_count), speakers, strict=True):
            case.update(neural_voice.describe(sid, case["rate"]))
    return {"round": label, "seed": str(draw.seed), "cases": cases}


def size_directions(case, step):
    # Only the initial, positive resize has a known starting geometry.
    # A later undo is relative to the actual outcome of the previous turn.
    if step or case["negative"] or not case["initial"].get("board"):
        return {}
    axes = {"width": "宽度", "height": "高度"}
    return {
        axes[key.rsplit("_", 1)[1]]: value > case["initial"][key]
        for key, value in case["stages"][0].items()
        if key.endswith(("_width", "_height")) and key in case["initial"] and value != case["initial"][key]
    }


def reversed_size(case, step, words):
    # Flag explicit contradictions in explanations as well as imperatives.
    # The sampled case, geometry and numeric goal remain locked for review.
    signals = {
        "宽度": (r"(?:太|过于?|有点|偏)窄|加宽|增宽|拉宽|变宽|放宽", r"(?:太|过于?|有点|偏)宽|变窄|缩窄|收窄"),
        "高度": (r"(?:太|过于?|有点|偏)[矮低]|加高|增高|拉高|变高", r"(?:太|过于?|有点|偏)高|降低|变矮|缩矮"),
    }
    for axis, increasing in size_directions(case, step).items():
        grow, shrink = signals[axis]
        if re.search(shrink if increasing else grow, words):
            return True
    return False


def prompts(deck):
    for r in deck["cases"]:
        page = r["initial"]["page"]
        for i, (target, goal) in enumerate(zip(r["stages"], r["intent"], strict=True)):
            key = r["id"] + "." + str(i + 1)
            context = f"电脑里当前打开的是{P[page]}。"
            if r["kind"] == "inquiry":
                context += "用户只是询问眼前的内容。用一个自然问句，不能要求操作，也不用额外声明别动。"
            elif r["negative"]:
                context += "这句只说话，不让电脑执行，明确表达不能动。"
            else:
                context += "请直接要求助手现在完成目标中的每个操作，不要汇报现状或询问方法。"
                directions = size_directions(r, i)
                if directions:
                    changes = "、".join(axis + ("增大" if more else "减小") for axis, more in directions.items())
                    context += f"按当前尺寸计算，{changes}。如果提到理由或方向，须与此一致。"
                if target.get("query"):
                    context += "这里要实际改变列表里的检索词，不能只打听当前列表是否已有匹配项。"
            if i:
                context += "这是同一段对话的下一句。" if r["negative"] else "这是上一个操作已完成后的新一句话。"
            # Do not introduce a filter, row name or a follow-up action
            # into a pure navigation task just because it visits this page.
            if "type" in target or "status" in target:
                context += "任务类型和状态均为列表筛选项，不能修改任务本身。"
            yield key, context, goal, r["style"]
            page = target.get("page", page)


def generate(deck, model_path, dest):
    # Only a local directory of data files. No hosted chat, tools, shell
    # commands, live desktop context or remote tokenizer implementations.
    os.environ["HF_HUB_OFFLINE"] = "1"
    import mlx.core as mx
    from mlx_lm import generate as complete
    from mlx_lm import load
    from mlx_lm.sample_utils import make_sampler

    path = Path(model_path).expanduser().resolve(strict=True)
    if not path.is_dir() or not list(path.glob("*.safetensors")):
        raise ValueError("Expected local MLX weights")
    model, tok = load(str(path), tokenizer_config={"trust_remote_code": False})
    system = (
        "你是正在用中文语音控制电脑的普通人。根据目标自由组织一句你会直接对助手说的话。"
        "保留标记内的名称、关键词、数字原字。可以变换语序和日常用词。不要复述标记，不输出引号。"
        "完整表达全部目标，不加其他操作或解释。不朗读背景。最多四十个字，只输出这一句话。"
    )
    done = {json.loads(s)["key"] for s in dest.read_text().splitlines()} if dest.exists() else set()
    with dest.open("a", encoding="utf8") as out:
        for i, (key, context, goal, style) in enumerate(prompts(deck)):
            if key in done:
                continue
            mx.random.seed((int(deck["seed"]) + i) % 2**31)
            messages = [
                {"role": "system", "content": system},
                {"role": "user", "content": f"{context}\n预期：{goal}。\n语气：{style}。"},
            ]
            prompt = tok.apply_chat_template(messages, add_generation_prompt=True, tokenize=False)
            reply = complete(
                model,
                tok,
                prompt=prompt,
                max_tokens=90,
                verbose=False,
                sampler=make_sampler(temp=0.9, top_p=0.9, top_k=30),
            ).strip()
            out.write(
                json.dumps({"key": key, "text": reply, "model": path.name}, ensure_ascii=False) + "\n"
            )
            out.flush()
            print(key, flush=True)


def review(deck, proposals, edits):
    rows = [json.loads(s) for s in proposals.read_text().splitlines()]
    order = list(prompts(deck))
    if [r["key"] for r in rows] != [o[0] for o in order] or edits.keys() - {r["key"] for r in rows}:
        raise ValueError("Every drawn turn must be reviewed in order")
    used = draw.history()
    cases = {r["id"]: {**r, "phrases": [], "source": []} for r in deck["cases"]}
    warnings = []
    for row, (key, _, goal, _) in zip(rows, order, strict=True):
        case = cases[key.split(".")[0]]
        words = row["text"]
        if key in edits:
            words, reason = edits[key]
            if not isinstance(reason, str) or not reason.strip():
                raise ValueError("Missing reason for " + key)
        # Only language and safety checks. Do not import an application
        # parser, decode the audio, rerank candidates or omit a failure.
        if not isinstance(words, str) or not re.fullmatch(
            r"[\u3400-\u9fffA-Za-z0-9，,。？！?！!、 ；;]{2,75}", words
        ):
            warnings.append((key, "格式"))
        elif any(s.lower() not in words.lower().replace(" ", "") for s in re.findall("「(.*?)」", goal)):
            warnings.append((key, "原词"))
        elif reversed_size(case, len(case["phrases"]), words):
            warnings.append((key, "核对尺寸方向与目标值"))
        elif (case["stages"][len(case["phrases"])].get("query")
              and re.search(r"有没有|有无|是否有|有没得|存不存在", words)):
            warnings.append((key, "核对检索动作和存在性询问"))
        elif case["kind"] == "inquiry" and not re.search(r"吗|呢|是不是|有没有|能不能|是否|有无|哪|什么|[?？]", words):
            warnings.append((key, "核对是否为纯询问"))
        elif re.search(
            r"支付|付款|发[送给]|对外|提交|删除任务|运行任务|启动任务|上传|密码|账号|验证码|购买|下载|转账",
            words,
        ):
            warnings.append((key, "范围"))
        elif draw.canon(words) in used:
            warnings.append((key, "重复"))
        else:
            used.add(draw.canon(words))
        print(key, goal, "→", words)
        case["phrases"].append(words)
        case["source"].append({**row, **({"edit": edits[key][1]} if key in edits else {})})
    if warnings:
        raise ValueError(warnings)
    return [acoustics.scenario(r) for r in cases.values()]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=["draw", "write", "review", "seal"])
    p.add_argument("label")
    p.add_argument("--count", type=int, default=48)
    p.add_argument("--boards", type=int, default=0, help="Number of canvas tasks within --count")
    p.add_argument("--sheets", type=int, default=0, help="Number of private workbook tasks within --count")
    p.add_argument("--neural-count", type=int, default=0, help="Draw this many distinct Mandarin Kokoro speakers")
    p.add_argument("--room", action="store_true", help="Choose acoustic conditions at the draw step")
    p.add_argument("--model", type=Path)
    args = p.parse_args()
    if not re.fullmatch(r"[a-z0-9-]+", args.label) or (draw.OUT / args.label).exists():
        p.error("Use a new round name")
    d = draw.ROOT / "drafts" / args.label
    agenda, proof = d / "goals.json", d / "goals.sha256"
    proposals, changes = d / "suggestions.jsonl", d / "edits.json"
    if args.mode == "draw":
        deck = create(args.label, args.count, args.boards, args.sheets, args.room, neural_count=args.neural_count)
        d.mkdir(mode=0o700, parents=True, exist_ok=False)
        agenda.write_text(json.dumps(deck, ensure_ascii=False, indent=1) + "\n")
        proof.write_text(hashlib.sha256(agenda.read_bytes()).hexdigest())
        print("Drawn", len(deck["cases"]), proof.read_text())
        return
    if proof.read_text() != hashlib.sha256(agenda.read_bytes()).hexdigest():
        p.error("The original goals changed")
    deck = json.loads(agenda.read_text())
    if args.mode == "write":
        if not args.model:
            p.error("Use --model with a local MLX directory")
        generate(deck, args.model, proposals)
        return
    cases = review(deck, proposals, json.loads(changes.read_text()) if changes.exists() else {})
    stamp = hashlib.sha256(json.dumps(cases, ensure_ascii=False).encode()).hexdigest()
    if args.mode == "review":
        (d / "review.sha256").write_text(stamp)
    elif (d / "review.sha256").read_text() == stamp:
        draw.seal(args.label, cases, deck["seed"])
    else:
        p.error("Review the final wording before synthesis")


if __name__ == "__main__":
    main()
