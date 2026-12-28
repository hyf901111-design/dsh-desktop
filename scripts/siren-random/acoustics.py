"""Optional room and hesitation conditions. Never read transcripts or results."""

import array
import math
import random
import re


def environment(case):
    """Choose background conditions before generating any speech."""
    rng = random.Random(case["audioSeed"] ^ 0x524F4F4D)
    hz = rng.choice([0, 0, 0, 0, 50, 60])
    snr = rng.choice([16, 18, 21, 25]) if hz else rng.choice([None, None, 22, 26, 31])
    return {**case, "noise": snr, "acoustics": {"hz": hz}}


def scenario(case):
    """Generate once from the sealed audio seed, independent of the two clients."""
    if "acoustics" not in case:
        return case
    rng = random.Random(case["audioSeed"] ^ 0x5041555345)
    conditions = []
    for text in case["phrases"]:
        # A speaker can hesitate between clauses or before an objection.
        # Never split a numeral, a name, or a word at an arbitrary index.
        cuts = [
            (m.start(), m.end())
            for m in re.finditer(r"[，,；;。！？?!]+", text)
            if len(text[:m.start()].strip()) >= 2 and len(text[m.end():].strip()) >= 2
            and not (re.search(r"[0-9零一二两三四五六七八九十百千万]\s*$", text[:m.start()])
                     and re.match(r"\s*[0-9零一二两三四五六七八九十百千万]", text[m.end():]))
        ]
        if not cuts:
            cuts = [(m.start(), m.start()) for m in re.finditer(r"然后|接着|并且|算了|不对|再把", text) if m.start() >= 3]
        row = {"lead": rng.randrange(300, 621, 20) if case["noise"] else 0}
        if cuts and rng.random() < 0.83:
            row.update(cut=rng.choice(cuts), pause=rng.randrange(160, 581, 20))
        conditions.append(row)
    return {**case, "acoustics": {**case["acoustics"], "clips": conditions}}


def voiced(samples):
    # 20 ms clean-speech frames, sampled before adding the ambient bed.
    frames = [i for i in range(0, len(samples), 320) if sum(x*x for x in samples[i:i+320]) > 320 * 32**2]
    if not frames:
        raise ValueError("Synthesizer produced an empty phrase")
    return frames[0], min(len(samples), frames[-1] + 320)


def phrase(text, setting, say):
    if "cut" not in setting:
        pcm = say(text)
        return pcm[:voiced(pcm)[1]]
    start, end = setting["cut"]
    if (not 0 < start <= end < len(text)
            or not re.fullmatch(r"[，,；;。！？?!]*", text[start:end])
            or not 160 <= setting["pause"] <= 580):
        raise ValueError("Invalid clause boundary")
    a, b = say(text[:start]), say(text[end:])
    # Leave the syllables intact. Between the last and first active
    # frames replace the synthesizer pauses with a measured pause.
    first, last = voiced(b)
    return a[:voiced(a)[1]] + array.array("h", [0]) * (setting["pause"] * 16) + b[first:last]


def render(text, row, index, say, ng):
    room = row.get("acoustics", {})
    settings = room["clips"][index] if room else {}
    a = phrase(text, settings, say)
    rms = math.sqrt(sum(x * x for x in a) / len(a))
    a = array.array("h", [0]) * (settings.get("lead", 0) * 16) + a
    end = len(a)
    a.extend([0] * 11200)
    raw = array.array("h")
    nf = rms * 10 ** (-row["noise"] / 20) if row["noise"] else 0
    z = 0
    hz = room.get("hz", 0)
    if hz:
        phase = ng.uniform(0, math.tau)
        step = math.tau * hz / 16000
    for x in a:
        if nf:
            z = z * 0.8 + ng.gauss(0, nf * 0.6)
        noise = z
        if hz:
            # Unit RMS for the fundamental plus a weak second harmonic.
            hum = (math.sin(phase) + 0.25 * math.sin(2 * phase)) * math.sqrt(2 / 1.0625)
            noise = nf * math.sqrt(0.96) * hum + 0.2 * z
            phase += step
        raw.append(max(-32768, min(32767, round((x + noise) * row["gain"]))))
    return end, raw
