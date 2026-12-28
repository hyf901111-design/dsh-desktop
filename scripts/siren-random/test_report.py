"""Report arithmetic and provenance only. No voice commands or playback."""

import base64
import hashlib
import io
import json
import secrets
import tempfile
import unittest
import wave
from pathlib import Path

import report
import report_diagnostics as diagnostics


def trial(desk, rev, durations, *, verified=True):
    def score(value):
        return {"status": "完成" if value is not None else "未完成", "ms": value,
                "strict": value is not None and value >= 150}
    return {
        "round": secrets.token_hex(8), "deck": secrets.token_hex(32), "desk": desk,
        "cohort": rev if verified else None,
        "cases": [
            {"id": secrets.token_hex(4), "negative": False, "audio": [secrets.token_hex(32)],
             "a": score(a), "b": score(b)} for a, b in durations
        ],
    }


class PortableAudio(unittest.TestCase):
    def test_recordings_stay_separate_from_metadata_and_match_the_sealed_audio(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            path, out = root / "input.pcm", root / "report.html"
            frames = secrets.token_bytes(2048)
            path.write_bytes(frames)
            digest = hashlib.sha256(frames).hexdigest()
            metadata = {"title": "查看 </script> & 录音", "audio": [digest]}
            report.write_page(out, metadata, {digest: path})
            page = out.read_text(encoding="utf-8")
            data = page.split('<script id="data" type="application/json">')[1].split("</script>")[0]
            self.assertEqual(json.loads(data), metadata)
            audio = page.split(f'id="wav-{digest}">')[1].split("</script>")[0]
            with wave.open(io.BytesIO(base64.b64decode(audio, validate=True))) as wav:
                self.assertEqual((wav.getnchannels(), wav.getsampwidth(), wav.getframerate()), (1, 2, 16000))
                self.assertEqual(wav.readframes(wav.getnframes()), frames)
            path.write_bytes(secrets.token_bytes(len(frames)))
            with self.assertRaisesRegex(ValueError, "Recording changed"):
                report.write_page(out, metadata, {digest: path})
            self.assertEqual(page, out.read_text(encoding="utf-8"))


class Diagnostics(unittest.TestCase):
    def test_checks_segment_identity_build_and_seal_before_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            parent = Path(tmp)
            scope = parent / "build"
            label, name = secrets.token_hex(5), secrets.token_hex(8)
            segment = scope / "diagnostics" / (name + "-pcm.ndjson")
            seal = parent / "suite" / "fixtures" / label / "seal.json"
            copy = scope / "fixtures" / label / "seal.json"
            program = scope / "program.sha256"
            for path in (segment, seal, copy):
                path.parent.mkdir(parents=True)
            seal.write_bytes(secrets.token_bytes())
            copy.write_bytes(seal.read_bytes())
            program.write_bytes(secrets.token_bytes())
            obs = {"id": secrets.token_hex(4)}
            segment.write_text(json.dumps(obs))
            record = {"run": name, "source": str(segment.relative_to(parent)), "sha256": diagnostics.digest(segment),
                      "sealSHA": diagnostics.digest(seal), "programSHA": diagnostics.digest(program)}
            self.assertEqual(diagnostics.read_segment(parent, record, seal), [obs])
            for field in ("sha256", "programSHA", "sealSHA", "run"):
                with self.subTest(field=field), self.assertRaises(ValueError):
                    diagnostics.read_segment(parent, {**record, field: secrets.token_hex(32)}, seal)
            with self.assertRaisesRegex(ValueError, "local diagnostic"):
                diagnostics.read_segment(parent, {**record, "source": str(segment)}, seal)
            segment.write_text("")
            with self.assertRaisesRegex(ValueError, "artifacts changed"):
                diagnostics.read_segment(parent, record, seal)

    def test_file_input_must_be_identifiable_and_cannot_replace_a_live_listener(self):
        rev = secrets.token_hex(5)
        task = {"clips": [{}]}
        row = {"product": "pcm", "commandModel": True, "traceVersion": 2, "geometry": secrets.token_hex(32),
               "rev": rev, "audio": [{"device": "file", "source": "pcm", "maxLag": 0}]}
        for edit in ({"product": "sky"}, {"product": "siren"}, {"rev": secrets.token_hex(5)},
                     {"traceVersion": 1}, {"commandModel": False}, {"audio": []},
                     *({"audio": [{**row["audio"][0], **patch}]} for patch in (
                         {"device": "mic"}, {"source": "loopback"}, {"maxLag": 43}, {"listener": None}
                     ))):
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                diagnostics.evaluate({**row, **edit}, task, rev)


class Comparisons(unittest.TestCase):
    def test_one_shared_success_only_has_a_point_estimate(self):
        cases = trial(["old", "new"], "v1", [(560, 320), (None, 400)])["cases"]
        data = report.intervals(cases)
        self.assertEqual(data["ms"], [240])
        self.assertEqual(data["strictMs"], [240])
        self.assertEqual(len(data["pp"]), 3)
        self.assertIsNone(report.intervals(cases[1:])["ms"])

    def test_weights_tasks_not_rounds_and_never_includes_negatives_in_success(self):
        desk = ["Siren old", "Siren new"]
        a = trial(desk, "same", [(740, 690), (1200, 840), (1500, 100), (None, 910)])
        b = trial(desk, "same", [(None, 810)])
        b["cases"].append({"negative": True, "audio": [secrets.token_hex(32)], "id": secrets.token_hex(4)})
        comparison, = report.batches([a, b])
        self.assertEqual(comparison["members"], [0, 1])
        self.assertEqual(comparison["pp"][0], 40)
        self.assertEqual(comparison["ms"][0], 360)
        self.assertEqual(comparison["strictMs"][0], 205)

    def test_no_shared_audio_or_duplicate_trials_and_no_mixing_revisions(self):
        old, new = ["Siren old", "Siren new"], ["Siren old", "Siren other"]
        a = trial(old, "v1", [(580, 750)])
        b = trial(old, "v1", [(900, 690)])
        c = trial(new, "v1", [(390, 680)])
        groups = report.batches([a, c, b, trial(old, "v2", []), trial(old, "v1", [], verified=False)])
        self.assertEqual([g["members"] for g in groups], [[0, 2], [1], [3], [4]])
        for key in ["round", "deck"]:
            with self.assertRaises(ValueError):
                report.batches([a, {**b, key:a[key]}])
        b["cases"][0]["audio"] = a["cases"][0]["audio"]
        with self.assertRaises(ValueError):
            report.batches([a, b])

    def test_mismatched_device_or_session_separates_otherwise_identical_builds(self):
        def signature(**fields):
            row = dict(product="siren", rev="r1", geometry="g", listenerBuild="x",
                       sceneVersion=2, traceVersion=1, route=[(10, 48000)])
            return report.session_key([{"a":row}, {"a":{**row, **fields}}], {"a":{"window":9500}})
        self.assertIsNone(signature(listenerBuild=None))
        for change in (dict(rev="r2"), dict(listenerBuild="y"), dict(route=[(11, 48000)]),
                       dict(sceneVersion=3), dict(traceVersion=2)):
            self.assertNotEqual(signature(), signature(**change))


if __name__ == "__main__":
    unittest.main()
