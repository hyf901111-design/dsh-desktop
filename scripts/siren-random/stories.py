"""Draw goals first. An independent local writer gets no sample requests or ASR output."""

import argparse
import hashlib
import json
import os
import re
from pathlib import Path

import draw
from draw import F, P, Q, choose, pick, rng, types


def change_of_mind(page, target):
    field, values = F[page]
    previous = draw.option(page, [target[field]])
    return f"同一句里明确否定或纠正原选项「{values[previous]}」，最后肯定选择「{values[target[field]]}」"


def describe(page, target):
    dest = target["page"]
    needs = [] if dest == page else [f"目标页「{P[dest]}」"]
    for field, value in target.items():
        if field == "page":
            continue
        if field in ("left", "right"):
            side = "左" if field == "left" else "右"
            needs.append(side + "侧边栏" + ("可见" if value else "收起"))
        elif field == "query":
            needs.append(f"当前列表的搜索词是「{value}」" if value else "只清除搜索框里的字")
        elif field == "type":
            needs.append(f"类型筛选为「{types[value]}」")
        else:
            name = {"category": "分类", "status": "状态筛选", "library": "标签"}[field]
            needs.append(f"{name}为「{F[dest][1][value]}」")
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
    )
    return r


def create(label, count):
    if not 25 <= count <= 100:
        raise ValueError("Use 25–100 cases")
    mix = draw.mix(count - 3)
    mix["journey"] = 3
    jobs = [k for k, n in mix.items() for _ in range(n)]
    rng.shuffle(jobs)
    cases = []
    for i, kind in enumerate(jobs):
        r = scenario(kind)
        draw.assign_audio(r, label, i)
        cases.append(r)
    return {"round": label, "seed": str(draw.seed), "cases": cases}


def prompts(deck):
    for r in deck["cases"]:
        page = r["initial"]["page"]
        for i, (target, goal) in enumerate(zip(r["stages"], r["intent"], strict=True)):
            key = r["id"] + "." + str(i + 1)
            context = f"电脑里当前打开的是{P[page]}。"
            if i:
                context += "这是上一个操作已完成后的新一句话。"
            if page == "scheduled" or target.get("page") == "scheduled":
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
        "保留「」里的控件名称、关键词原字，允许调整词序和日常用词，不要念引号。"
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
    return list(cases.values())


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=["draw", "write", "review", "seal"])
    p.add_argument("label")
    p.add_argument("--count", type=int, default=48)
    p.add_argument("--model", type=Path)
    args = p.parse_args()
    if not re.fullmatch(r"[a-z0-9-]+", args.label) or (draw.OUT / args.label).exists():
        p.error("Use a new round name")
    d = draw.ROOT / "drafts" / args.label
    agenda, proof = d / "goals.json", d / "goals.sha256"
    proposals, changes = d / "suggestions.jsonl", d / "edits.json"
    if args.mode == "draw":
        d.mkdir(mode=0o700, parents=True, exist_ok=False)
        deck = create(args.label, args.count)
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
