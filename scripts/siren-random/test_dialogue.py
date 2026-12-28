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
import neural_voice
import stories


class Conversations(unittest.TestCase):
    def test_free_speech_draw_assigns_the_voice_before_writing(self):
        for n in (0, 1, 39, 40, 90):
            deck = stories.create("free", 90, boards=17, sheets=32, room=True, neural_count=n)
            chosen = [case for case in deck["cases"] if "tts" in case]
            self.assertEqual(len(chosen), n)
            ids = {case["tts"]["sid"] for case in chosen}
            self.assertEqual(len(ids), n)
            self.assertLessEqual(abs(len(ids.intersection(neural_voice.WOMEN)) * 2 - n), 1)
            for case in chosen:
                self.assertNotIn("phrases", case)
                expected = neural_voice.describe(case["tts"]["sid"], case["rate"])
                self.assertEqual(case["tts"], expected["tts"])
                self.assertEqual(case["speaker"], expected["speaker"])
        for n in (-1, 91, 49):
            with self.assertRaises(ValueError):
                stories.create("free", 48, neural_count=n)

    def test_spell_initials_for_synthesis_and_preserve_numbers(self):
        self.assertEqual(neural_voice.pronunciation("到MCP页查看123项"), "到 m c p 页查看123项")

    def test_pixel_units_are_separate_voice_tokens_without_changing_values(self):
        text = "宽123.5像素，高2048像素，旁边的像素图别动。"
        spoken = neural_voice.pronunciation(text)
        self.assertEqual(spoken, "宽123.5 像素，高2048 像素，旁边的像素图别动。")
        self.assertEqual(neural_voice.pronunciation(spoken), spoken)
        self.assertEqual(neural_voice.pronunciation("高度120像素"), "高度120 像素，")
        self.assertEqual(neural_voice.pronunciation("高12个像素左右"), "高12个像素左右")

    def test_draw_balances_distinct_mandarin_speakers_before_wording(self):
        for count in range(12, 61):
            deck = dialogue.create("draw", count, inquiries=True, kokoro=True)
            cases = deck["cases"]
            ids = {r["tts"]["sid"] for r in cases}
            self.assertEqual(len(ids), count)
            female = len(ids.intersection(neural_voice.WOMEN))
            male = len(ids.intersection(neural_voice.MEN))
            self.assertEqual(female + male, count)
            self.assertLessEqual(abs(female - male), 1)
            self.assertEqual(sum(r["negative"] for r in cases), round(count / 6))
            self.assertEqual(sum(r["kind"] == "inquiry" for r in cases), round(count / 6) // 2)
            for row in cases:
                profile = neural_voice.describe(row["tts"]["sid"], row["rate"])
                self.assertEqual(row["tts"], profile["tts"])
                self.assertEqual(row["speaker"], profile["speaker"])
                if row["kind"] == "inquiry":
                    self.assertTrue(row["negative"])
                    self.assertTrue(all(not t for t in row["stages"]))
                    self.assertTrue(all("自然问句" in context for _, context, _, _ in stories.prompts({"cases": [row]})))

    def test_missing_model_or_changed_voice_fails_before_sealing(self):
        cases = dialogue.create("draw", 12, kokoro=True)["cases"]
        with tempfile.TemporaryDirectory() as temp, patch.object(draw, "OUT", Path(temp)), \
                patch.dict("os.environ", {"SIREN_KOKORO_ARCHIVE": ""}):
            with self.assertRaises(RuntimeError):
                draw.seal("draw", cases, "sample")
            cases[0]["speaker"] = "Tingting"
            with self.assertRaises(ValueError):
                draw.seal("draw", cases, "sample")
            self.assertFalse((Path(temp) / "draw").exists())
        with self.assertRaises(ValueError):
            neural_voice.describe(2, 188)

    def test_ambiguous_existence_question_cannot_satisfy_a_search_goal(self):
        goal = {
            "id": "draw-01", "negative": False, "kind": "dialogue", "style": "随口问",
            "intent": ["在列表里搜索「星河」"], "initial": {"page": "plugin"},
            "stages": [{"page": "plugin", "query": "星河"}],
        }
        with tempfile.TemporaryDirectory() as temp, patch.object(draw, "history", return_value=set()), \
                patch("builtins.print"):
            proposals = Path(temp) / "proposals.ndjson"
            for text in ["看看列表里有没有星河", "帮我核对是否有星河", "有无名称带星河的？"]:
                proposals.write_text(json.dumps({"key": "draw-01.1", "text": text}) + "\n")
                with self.assertRaisesRegex(ValueError, "存在性询问"):
                    stories.review({"cases": [goal]}, proposals, {})

    def test_size_review_checks_the_requested_direction_before_synthesis(self):
        goal = {
            "id": "draw-01", "negative": False, "kind": "size", "style": "口语",
            "intent": ["「右上」的宽度改为「350」像素、高度改为「220」像素"],
            "initial": {"page": "research", "board": True, "b_width": 380, "b_height": 180},
            "stages": [{"page": "research", "b_width": 350, "b_height": 220}],
        }
        deck = {"cases": [goal]}
        context = next(stories.prompts(deck))[1]
        self.assertIn("宽度减小", context)
        self.assertIn("高度增大", context)
        self.assertNotIn("380", context)
        with tempfile.TemporaryDirectory() as temp, patch.object(draw, "history", return_value=set()), \
                patch.object(stories.acoustics, "scenario", side_effect=lambda item: item):
            proposals = Path(temp) / "proposals"
            key = "draw-01.1"
            for text in [
                "右上这张太窄了，给我改成350像素宽，220像素高",
                "右上这张加宽到350像素，再调到220像素高",
                "右上这个太高了，调成宽350高220吧",
                "右上这张宽调到350，再降低到220像素高",
            ]:
                proposals.write_text(json.dumps({"key": key, "text": text}) + "\n")
                with self.assertRaisesRegex(ValueError, "尺寸方向"):
                    stories.review(deck, proposals, {})
            corrected = "右上这张有点宽，缩窄到350像素，高度调到220像素"
            result, = stories.review(deck, proposals, {key: [corrected, "说明与尺寸变化相反"]})
            self.assertEqual(result["phrases"], [corrected])
            self.assertEqual(result["stages"], goal["stages"])
            self.assertEqual(result["source"][0]["edit"], "说明与尺寸变化相反")
        self.assertFalse(stories.size_directions(goal, 1))
        self.assertFalse(stories.size_directions(dict(goal, negative=True), 0))

    def test_new_page_defaults_count_as_partial_only(self):
        before = grade.goals({"page": None}, {"page": "plugin"})
        target = grade.goals(before, {"page": "scheduled", "status": "paused", "query": "晚间"})
        default = grade.goals(before, {"page": "scheduled"})
        self.assertNotEqual(target, default)
        self.assertFalse(grade.off_target(before, target, default))
        self.assertFalse(grade.off_target(before, target, dict(default, query=target["query"])))
        for unexpected in [dict(default, status="running"), dict(default, query="早晨"),
                           dict(default, left=False), dict(default, page="knowledge")]:
            self.assertTrue(grade.off_target(before, target, unexpected))
        running = dict(default, status="running")
        self.assertTrue(grade.off_target(running, target, default))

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
