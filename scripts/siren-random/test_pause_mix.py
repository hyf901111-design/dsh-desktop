"""Structural checks on fresh draws. No voice client or audio playback."""

import unittest
from unittest.mock import patch

import draw
import pause_mix


class PauseMix(unittest.TestCase):
    def test_draws_blind_goals_with_disjoint_text_and_real_clause_breaks(self):
        used = set()
        with patch.object(draw, "history", lambda: used.copy()):
            for label in ("first", "second"):
                cases = pause_mix.generate(label, 80)
                self.assertEqual({row["pauseIntent"] for row in cases},
                                 {"quote", "cancel", "do", "correct", "filters", "size"})
                for row in cases:
                    phrase, = row["phrases"]
                    key = draw.canon(phrase)
                    self.assertNotIn(key, used)
                    used.add(key)
                    audio, = row["acoustics"]["clips"]
                    a, b = audio["cut"]
                    self.assertEqual(phrase[a:b], "，")
                    self.assertTrue(0 < a < b < len(phrase))
                    self.assertIn(audio["pause"], range(160, 581, 20))
                    self.assertEqual(row["negative"], row["pauseIntent"] in ("quote", "cancel"))
                    goal, = row["stages"]
                    self.assertEqual(not goal, row["negative"])
                    changed = [k for k, v in goal.items() if row["initial"].get(k) != v]
                    count = 0 if row["negative"] else 2 if row["kind"] in ("size", "filters") else 1
                    self.assertEqual(len(changed), count)
                    if row["kind"] == "correct":
                        field, labels = draw.F[goal["page"]]
                        self.assertIn(labels[goal[field]], phrase[b:])
                        self.assertNotIn(labels[goal[field]], phrase[:a])
                    if row["kind"] == "value":
                        col, index = changed[0]
                        for literal in (row["initial"]["A" + index], row["initial"][col + "1"], str(goal[changed[0]])):
                            self.assertIn(literal, phrase)

    def test_rejects_an_invalid_name_or_too_small_a_batch(self):
        for label, count in (("../test", 50), ("ab", 11), ("ab", 101)):
            with self.assertRaises(ValueError):
                pause_mix.generate(label, count)


if __name__ == "__main__":
    unittest.main()
