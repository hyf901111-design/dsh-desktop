"""Audit sealed speech batches, without looking at either product's results."""

import argparse
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

import draw
import grade


class Wording:
    """Track exact wording and surface resemblance independently of intent."""

    def __init__(self):
        self.first = {}
        self.sizes = {}
        self.postings = defaultdict(list)

    def add(self, key, phrase):
        words = draw.canon(phrase)
        grade.require(words, f"Empty utterance after normalization at {key}")
        if words in self.first:
            raise ValueError(f"Repeated wording at {key} and {self.first[words]}")
        self.first[words] = key
        # Report, never discard, close paraphrases. Small numbers and one
        # changed option can make two distinct tasks look almost identical.
        grams = {words[i:i + 3] for i in range(len(words) - 2)}
        overlap = Counter(previous for gram in grams for previous in self.postings[gram])
        best, score = None, 0
        for previous, shared in sorted(overlap.items()):
            ratio = shared / (len(grams) + self.sizes[previous] - shared)
            if ratio > score:
                best, score = previous, ratio
        self.sizes[key] = len(grams)
        for gram in grams:
            self.postings[gram].append(key)
        if score >= 0.8:
            return {"turn": key, "prior": best, "jaccard": round(score, 4)}


def audit(labels):
    grade.require(len(labels) == len(set(labels)), "Pass each round only once")
    seen = Wording()
    audio = {}
    fixed = Path(__file__).resolve().parents[2] / "test/fixtures/siren-voice-replay.json"
    legacy = {draw.canon(row["phrase"]) for row in json.loads(fixed.read_text())}
    facts = []
    for label in labels:
        tasks = grade.getdata(label)
        similar, rates = [], []
        speakers = Counter()
        edits = changed = generated = pauses = turns = 0
        for t in tasks.values():
            rates.append(t["rate"])
            if "source" in t:
                for item, final in zip(t["source"], t["phrases"], strict=True):
                    generated += 1
                    edits += int("edit" in item)
                    # Unlike duplicate detection, retain courtesy words here.
                    changed += int(re.sub(r"[\W_]", "", item["text"]) != re.sub(r"[\W_]", "", final))
            pauses += sum(bool(c.get("pause")) for c in t.get("acoustics", {}).get("clips", []))
            for i, (phrase, clip) in enumerate(zip(t["phrases"], t["clips"], strict=True), 1):
                turns += 1
                speakers[t["speaker"]] += 1
                key = f"{t['id']}.{i}"
                grade.require(draw.canon(phrase) not in legacy, f"Legacy fixture at {key}")
                digest = clip["sha256"]
                if digest in audio:
                    raise ValueError(f"Repeated PCM at {key} and {audio[digest]}")
                audio[digest] = key
                near = seen.add(key, phrase)
                if near:
                    similar.append(near)
        facts.append(dict(
            round=label, deck=next(iter(tasks.values()))["deck"], tasks=len(tasks),
            multi=sum(len(t["clips"]) > 1 for t in tasks.values()), turns=turns,
            voices=dict(speakers), rates=[min(rates), max(rates)], pauses=pauses,
            generated=generated, reviewedEdits=edits, changedWords=changed, similar=similar,
        ))
    return dict(rounds=facts, uniquePhrases=len(seen.first), uniqueAudio=len(audio),
                tasks=sum(r["tasks"] for r in facts), near=sum(len(r["similar"]) for r in facts))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rounds", nargs="+", help="Provide complete round names in generation order")
    print(json.dumps(audit(parser.parse_args().rounds), ensure_ascii=False, indent=2))
