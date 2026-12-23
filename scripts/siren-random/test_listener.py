"""Offline preflight and evidence checks. No live app, microphone or score."""

import secrets
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

import grade
import play


class Listener(unittest.TestCase):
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
