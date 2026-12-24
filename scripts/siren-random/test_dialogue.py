"""Check new draws in memory, without generating speech or invoking any client."""

import collections
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import dialogue
import draw
import grade
import stories


class Conversations(unittest.TestCase):
    def test_turns_require_a_real_change_and_undo_preserves_the_first_edit(self):
        for count in range(12, 61):
            deck = dialogue.create("sample", count)
            cases = deck["cases"]
            self.assertEqual(count, len({c["id"] for c in cases}))
            self.assertEqual(len(list(stories.prompts(deck))), sum(len(c["stages"]) for c in cases))
            speakers = collections.Counter(c["speaker"] for c in cases)
            self.assertEqual(set(speakers), set(dialogue.SPEAKERS))
            self.assertLessEqual(max(speakers.values()) - min(speakers.values()), 1)
            self.assertEqual(sum(c["negative"] for c in cases), round(count / 6))
            for case in cases:
                self.assertNotIn("phrases", case)
                self.assertIn(case["gap"], range(1800, 3601))
                self.assertIn("hz", case["acoustics"])
                steps = case["stages"]
                self.assertIn(len(steps), (2, 3, 4))
                self.assertEqual(case["negative"], case["kind"] == "discussion")
                if case["negative"]:
                    self.assertTrue(all(not step for step in steps))
                    continue
                start = case["initial"]
                previous = grade.goals({"page": None}, start)
                history = [previous]
                for step, intent in zip(steps, case["intent"], strict=True):
                    current = grade.goals(previous, step)
                    self.assertNotEqual(previous, current)
                    if "query" in step:
                        field = draw.F[current["page"]][0]
                        self.assertIn((current["page"], current[field]), draw.Q)
                        if step["query"]:
                            self.assertIn("「" + step["query"] + "」", intent)
                    self.assertTrue(intent.strip())
                    history.append(current)
                    previous = current
                if case["kind"] in ("layout", "ledger"):
                    self.assertEqual(sum(start[k] != v for k, v in history[2].items()), 2)
                    if len(steps) == 3:
                        self.assertEqual(history[3], history[1])

    def test_seal_goals_before_requesting_wording_and_prevent_overwrite(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(draw, "ROOT", Path(temp)), \
                patch.object(draw, "OUT", Path(temp) / "fixtures"), \
                patch("sys.argv", ["dialogue.py", "test-chat"]), patch("builtins.print"):
            dialogue.main()
            folder = Path(temp) / "drafts" / "test-chat"
            raw = (folder / "goals.json").read_bytes()
            self.assertEqual(hashlib.sha256(raw).hexdigest(), (folder / "goals.sha256").read_text())
            self.assertEqual(len(json.loads(raw)["cases"]), 24)
            with self.assertRaises(FileExistsError):
                dialogue.main()
            self.assertEqual((folder / "goals.json").read_bytes(), raw)


if __name__ == "__main__":
    unittest.main()
