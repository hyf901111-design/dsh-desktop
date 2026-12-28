"""Focused checks for audio generation, independent of the product and any speaker."""

import array
import math
import random
import secrets
import unittest

import acoustics


def tone(text):
    a = array.array("h", [0]) * 640
    for k in range(16):
        a.extend(round(2100 * math.sin(math.tau * (k * 320 + n) * (325 if len(text) % 2 else 450) / 16000))
                 for n in range(320))
    return a + array.array("h", [0]) * 2560


class Conditions(unittest.TestCase):
    def test_no_synthetic_boundary_inside_a_number(self):
        for i in range(128):
            rng = random.Random(secrets.randbits(64))
            number = f"{rng.randint(10, 999)},{rng.randint(100, 999)}"
            words = ["金额" + number + "到期", "数量一百，三十"]
            case = {"phrases": words, "audioSeed": rng.getrandbits(56)}
            planned = acoustics.scenario(acoustics.environment(case))
            self.assertEqual(planned, acoustics.scenario(acoustics.environment(case)))
            self.assertTrue(all("cut" not in clip for clip in planned["acoustics"]["clips"]))

    def test_silence_and_retraction_are_one_recording(self):
        for ms in (160, 340, 580):
            setting = {"cut": (4, 5), "pause": ms}
            words = "第一小节，第二小节"
            parts = []
            pcm = acoustics.phrase(words, setting, lambda part: parts.append(part) or tone(part))
            self.assertEqual(parts, words.split("，"))
            self.assertEqual(len(pcm), 640 + 2 * 5120 + ms * 16)
            self.assertTrue(all(x == 0 for x in pcm[5760:5760 + ms * 16]))
            self.assertTrue(any(pcm[-320:]))
            with self.assertRaises(ValueError):
                acoustics.phrase(words, dict(setting, cut=(3, 6)), tone)

    def test_signal_timing_and_ambient_power(self):
        for hz in [0, 50, 60]:
            snr = random.randint(16, 30)
            row = {"acoustics": {"hz": hz, "clips": [{"lead": 540}]}, "noise": snr, "gain": .93}
            end, raw = acoustics.render("测试", row, 0, tone, random.Random(987))
            self.assertEqual(len(raw) - end, 11200)
            self.assertEqual(end, 5760 + 540 * 16)
            self.assertEqual(raw, acoustics.render("测试", row, 0, tone, random.Random(987))[1])
            signal = sum((x * row["gain"])**2 for x in tone("测试")[:5760]) / 5760
            power = sum(x*x for x in raw[end:]) / 11200
            self.assertAlmostEqual(10 * math.log10(signal / power), snr, delta=.65)
            if hz:
                sine = sum(x * math.sin(math.tau * hz * i / 16000) for i, x in enumerate(raw[end:]))
                cosine = sum(x * math.cos(math.tau * hz * i / 16000) for i, x in enumerate(raw[end:]))
                self.assertGreater(2 * (sine**2 + cosine**2) / (11200**2 * power), .85)

    def test_ordinary_draw_stays_sample_compatible(self):
        words = "试音"
        for snr in (None, 24, 28, 31):
            row = {"noise": snr, "gain": 1.1}
            end, got = acoustics.render(words, row, 0, tone, random.Random(13))
            self.assertEqual(end, 5760)
            self.assertEqual(len(got), end + 11200)
            ng = random.Random(13)
            clean = tone(words)[:end]
            rms = math.sqrt(sum(x*x for x in clean) / len(clean))
            z = 0
            expected = array.array("h")
            for x in clean + array.array("h", [0]) * 11200:
                if snr:
                    z = z * .8 + ng.gauss(0, rms * 10**(-snr / 20) * .6)
                expected.append(round((x + z) * row["gain"]))
            self.assertEqual(got, expected)


if __name__ == "__main__":
    unittest.main()
