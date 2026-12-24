"""Offline preflight and evidence checks. No live app, microphone or score."""

import secrets
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

import grade
import play


class Listener(unittest.TestCase):
    def test_observer_versions_have_to_match_within_and_across_runs(self):
        base = {"sceneVersion": 2, "traceVersion": 1}
        first = {"x": base, "y": base}
        grade.same_observer(first)
        grade.same_observer(first, first)
        for change in [{"sceneVersion": 1}, {"traceVersion": 0}]:
            other = {**base, **change}
            with self.assertRaisesRegex(ValueError, "observers"):
                grade.same_observer({"x": base, "y": other})
            with self.assertRaisesRegex(ValueError, "observers"):
                grade.same_observer(first, {"x": other, "y": other})

    def test_comparison_checks_matching_control_positions_when_available(self):
        one, two = secrets.token_hex(32), secrets.token_hex(32)
        self.assertEqual(grade.validate_geometry(one), one)
        for invalid in (None, 1, "a", one + "\n", "G" * 64, "a" * 63):
            with self.assertRaises(ValueError):
                grade.validate_geometry(invalid)
        a = {"x": {"geometry": one}, "y": {"geometry": two}}
        grade.same_geometry(a, a)
        grade.same_geometry({"x": {}}, {"x": {}})
        for b in [{"x": {"geometry": one}}, {"x": {}, "y": {}},
                  {"x": {"geometry": two}, "y": {"geometry": two}}]:
            with self.assertRaises(ValueError):
                grade.same_geometry(a, b)

    def test_each_turn_starts_with_the_preceding_state_and_click_count(self):
        start = {"page": "scheduled", "status": "all"}
        middle = {**start, "clicks": 1, "status": "enabled"}
        end = {**middle, "clicks": 2, "status": "paused"}
        clips = [{"start": 0, "tail": 1400}, {"start": 5000, "tail": 6400}]
        events = [(1319, middle), (5100, middle), (6877, end)]
        self.assertEqual(grade.first_actions(clips, events, start), [-81, 477])
        self.assertEqual(grade.first_actions(clips, events[:-1], start), [-81, None])
        complete = {"status": "完成", "early": False, "firstActions": [0, 45]}
        self.assertTrue(grade.strict_completion(complete))
        for part in [{"early": True}, {"wrongChoice": True}, {"unresolvedClicks": True},
                     {"status": "误操作"}, {"firstActions": [False, None]}, {"firstActions": [130, -1]}]:
            self.assertFalse(grade.strict_completion({**complete, **part}))

    def test_rejected_choice_and_missing_click_evidence_are_separate_from_the_final_result(self):
        start = {"page": "plugin", "category": "plugins"}
        goal = {**start, "category": "skills"}
        settled = {**goal, "clicks": 1, "clicked": "技能4"}
        def path(*views):
            return grade.correction_path(start, goal, list(enumerate(views)))

        self.assertEqual(path(start, settled, settled), {"wrongChoice": False, "unresolvedClicks": False})
        self.assertEqual(path({**start, "clicks": 1, "clicked": "插件（3）"}, {**settled, "clicks": 2}),
                         {"wrongChoice": True, "unresolvedClicks": False})
        self.assertTrue(path({**start, "category": "apps"}, settled)["wrongChoice"])
        self.assertTrue(path({**settled, "clicked": "…"})["unresolvedClicks"])
        self.assertTrue(path({**settled, "clicks": 2})["unresolvedClicks"])

    def test_claimed_product_and_version_have_to_match_every_clip(self):
        def clip(product="sky", build="1.0-45"):
            return {"listener": {"product": product, "build": build}}

        self.assertEqual(grade.listener_version("sky", [clip(), clip()]), "1.0-45")
        self.assertEqual(grade.listener_version("siren", [clip("siren")]), "1.0-45")
        # Archived Siren-only rounds predate the signed input monitor.
        self.assertIsNone(grade.listener_version("siren", [{}, {}]))
        for product, items in [
            ("sky", [{}]), ("sky", [clip(), {}]), ("sky", [clip(), clip("siren")]),
            ("siren", [clip()]), ("siren", [clip("siren"), {}]), ("sky", [clip(), clip(build="2.0-13")]),
            ("sky", [clip(build="x\n")]), ("sky", [clip(build="bad/field")]), ("sky", [{"listener": {}}]),
        ]:
            with self.assertRaises(ValueError):
                grade.listener_version(product, items)

    def test_hardware_and_mismatched_owner_cannot_pass(self):
        device = 100 + secrets.randbelow(8000)
        root = Path("/not-launched")
        idle = f"{device} Splashtop Remote Sound default-in  active 0 44100 512"
        active = idle.replace("active 0", "active 1")
        owner = f"ready sky {device} 1.0-45"
        for line, answer in [
            (idle, owner), (active.replace("Splashtop Remote Sound", "Built-in"), owner),
            (active + " default-out", owner), (active, owner.replace("sky", "siren")),
            (active, owner.replace(str(device), str(device + 1))), (active, "multiple listeners"),
            (active, subprocess.CalledProcessError(1, "listener")),
        ]:
            with patch.object(subprocess, "check_output", side_effect=[line, answer]), self.assertRaises(ValueError):
                play.audio_ready(root, "sky")
        with patch.object(subprocess, "check_output", side_effect=[active, owner]):
            self.assertEqual(play.audio_ready(root, "sky"), (str(device), "1.0-45"))
        with patch.object(subprocess, "check_output", return_value=active), self.assertRaises(ValueError):
            play.audio_ready(root, "siren")

    def test_preflight_never_starts_playback_or_counts_a_focus_gap(self):
        calls, polls = [], []
        clock = [0.0]

        def status(label):
            self.assertEqual(label, "status ")
            polls.append(clock[0])
            return "QA status " + ("false" if len(polls) == 3 else "true") + " false false {}"

        with patch.object(play.time, "monotonic", lambda: clock[0]), \
                patch.object(play.time, "sleep", lambda seconds: clock.__setitem__(0, clock[0] + seconds)), \
                patch.object(play, "audio_ready", return_value=("1", "1.0-45")):
            play.await_voice(Path("."), calls.append, status, 10)
            self.assertTrue(polls[-1] - polls[3] >= 2)
            with self.assertRaises(TimeoutError):
                play.await_voice(Path("."), calls.append, lambda _: "QA status false false false {}", 3)
        self.assertEqual(set(calls), {"info"})


if __name__ == "__main__":
    unittest.main()
