import unittest
from unittest.mock import patch

import diversity
import draw


def batch(name, word, digest):
    return {"a": dict(id=name + "-01", phrases=[word], clips=[{"sha256": digest}],
                      rate=170, speaker="voice", deck="example")}


class DrawAuditTest(unittest.TestCase):
    def test_repeated_type_draws_cover_new_forms_without_recycling_or_changing_a_goal(self):
        # Exercise the random sampler only. Do not synthesize any clips
        # or send these unscored cases to the client.
        old = set()
        with patch.object(draw, "history", side_effect=lambda: set(old)), patch.object(draw, "seal") as seal:
            for _ in range(5):
                draw.draw("dry-run", {"type": 24})
                items = seal.call_args.args[1]
                self.assertEqual(len(items), 24)
                for item in items:
                    phrase, = item["phrases"]
                    target = item["stages"][0]["type"]
                    self.assertNotEqual(target, item["initial"]["type"])
                    self.assertEqual([v for v, label in draw.types.items() if label in phrase], [target])
                    self.assertNotIn(draw.canon(phrase), old)
                    old.add(draw.canon(phrase))
        self.assertEqual(len(old), 120)

    def test_rejects_a_reused_legacy_fixture_before_any_playback(self):
        from pathlib import Path
        import json

        path = Path(__file__).resolve().parents[2] / "test/fixtures/siren-voice-replay.json"
        phrase = json.loads(path.read_text())[0]["phrase"]
        with patch.object(diversity.grade, "getdata", return_value=batch("a", phrase, "a")):
            with self.assertRaisesRegex(ValueError, "Legacy fixture"):
                diversity.audit(["a"])

    def test_duplicate_between_rounds_even_with_a_new_voice_and_wrapper(self):
        first = batch("a", "上午的散步安排改到周四", "a")
        other = batch("b", "请帮我，上午的散步安排改到周四！", "b")
        with patch.object(diversity.grade, "getdata", side_effect=[first, other]):
            with self.assertRaisesRegex(ValueError, "Repeated wording"):
                diversity.audit(["a", "b"])

    def test_duplicate_recording_under_another_request(self):
        with patch.object(diversity.grade, "getdata", side_effect=[
            batch("a", "临江小径的历史记录", "x"), batch("b", "高山咖啡产地", "x")
        ]):
            with self.assertRaisesRegex(ValueError, "Repeated PCM"):
                diversity.audit(["a", "b"])

    def test_resemblance_is_reported_without_changing_the_draw(self):
        start = "把上周末的野外摄影路线记录归到摄影资料第"
        with patch.object(diversity.grade, "getdata", side_effect=[
            batch("a", start + "一", "a"), batch("b", start + "二", "b")
        ]):
            summary = diversity.audit(["a", "b"])
        self.assertEqual((summary["tasks"], summary["near"]), (2, 1))
        self.assertEqual(summary["rounds"][1]["similar"][0]["prior"], "a-01.1")

    def test_distinguishes_punctuation_cleanup_from_rewording(self):
        a = batch("a", "请帮我找风铃", "a")
        b = batch("b", "帮我找落叶", "b")
        a["a"]["source"] = [{"text": "请帮我找「风铃」。", "edit": "去掉标点"}]
        b["a"]["source"] = [{"text": "找落叶", "edit": "补充动词前的请求"}]
        with patch.object(diversity.grade, "getdata", side_effect=[a, b]):
            summary = diversity.audit(["a", "b"])
        self.assertEqual([r["changedWords"] for r in summary["rounds"]], [0, 1])
        self.assertEqual([r["reviewedEdits"] for r in summary["rounds"]], [1, 1])


if __name__ == "__main__":
    unittest.main()
