"""Optional offline speech for Mandarin command trials. No client dependency."""

import array
import hashlib
import os
import re
import subprocess
import tarfile
import tempfile
from contextlib import contextmanager
from importlib import metadata
from pathlib import Path
from threading import Lock

# https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html
MODEL = "kokoro-int8-multi-lang-v1_1"
DIGEST = "259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c"
RUNTIME = "2.0.4"
WOMEN = range(3, 58)
MEN = range(58, 103)


def pronunciation(text):
    # The English lexicon omits acronyms such as MCP. The recognizers and
    # grader must still receive the unmodified recording and reference.
    # Kokoro can split the UTF-8 token for the pixel unit after a
    # numeral and silently lose 素. Separate the tokens for speech only.
    # A simulated hesitation can also leave the unit at an unpunctuated
    # clause boundary. Mark the pause before trimming its output silence.
    text = re.sub(r"(?<=[0-9])(?=像素)", " ", text)
    if text.endswith("像素"):
        text += "，"
    return re.sub(r"[A-Za-z]+", lambda m: " " + " ".join(m[0].lower()) + " ", text)


def sample(rng, n):
    """Balanced draws without replacement, before requesting any words."""
    if not 1 <= n <= 90:
        raise ValueError("Draw 1 to 90 speakers")
    k = n // 2 + (rng.randrange(2) if n % 2 else 0)
    ids = rng.sample(WOMEN, k) + rng.sample(MEN, n - k)
    rng.shuffle(ids)
    return ids


def describe(sid, rate):
    if type(sid) is not int or (sid not in WOMEN and sid not in MEN) or not 166 <= rate <= 222:
        raise ValueError("Unrecognized Mandarin voice or rate")
    return {
        "speaker": f"Kokoro-zh-{sid:03}",
        "tts": {"engine": MODEL, "archiveSha256": DIGEST, "runtime": RUNTIME, "sid": sid,
                "speed": round(rate / 194, 4), "silenceScale": 0.32},
    }


def unpack(archive, work):
    with Path(archive).open("rb") as data:
        if hashlib.file_digest(data, "sha256").hexdigest() != DIGEST:
            raise ValueError("Unexpected Kokoro archive digest")
        data.seek(0)
        with tarfile.open(fileobj=data, mode="r:bz2") as package:
            for member in package:
                path = Path(member.name)
                if member.isdir():
                    continue
                if not member.isfile() or ".." in path.parts or not path.is_relative_to(MODEL):
                    raise ValueError("Unexpected member in Kokoro archive")
                package.extract(member, work, filter="data")
    return Path(work) / MODEL


@contextmanager
def renderer(cases):
    tagged = [r for r in cases if "tts" in r or r["speaker"].startswith("Kokoro-")]
    if not tagged:
        yield None
        return
    for row in tagged:
        expected = describe(row.get("tts", {}).get("sid"), row["rate"])
        if row["tts"] != expected["tts"] or row["speaker"] != expected["speaker"]:
            raise ValueError("Speaker details differ from the recorded draw")
    archive = os.environ.get("SIREN_KOKORO_ARCHIVE")
    if not archive:
        raise RuntimeError("Set SIREN_KOKORO_ARCHIVE to the verified local model package")
    if any(metadata.version(pkg) != RUNTIME for pkg in ("sherpa-onnx", "sherpa-onnx-core")):
        raise RuntimeError(f"Expected sherpa-onnx=={RUNTIME}")
    import numpy as np
    import sherpa_onnx as sherpa

    with tempfile.TemporaryDirectory(prefix="siren-speech-") as work:
        folder = unpack(archive, work)

        def files(*names):
            paths = [folder / name for name in names]
            if not all(p.exists() for p in paths):
                raise FileNotFoundError(names)
            return ",".join(map(str, paths))

        voice = sherpa.OfflineTtsKokoroModelConfig(
            model=files("model.int8.onnx"), voices=files("voices.bin"), tokens=files("tokens.txt"),
            lexicon=files("lexicon-us-en.txt", "lexicon-zh.txt"),
        )
        config = sherpa.OfflineTtsConfig(
            model=sherpa.OfflineTtsModelConfig(kokoro=voice, num_threads=3, provider="cpu"),
            rule_fsts=files("number-zh.fst", "phone-zh.fst", "date-zh.fst"),
        )
        if not config.validate():
            raise ValueError("Invalid speech model configuration")
        tts = sherpa.OfflineTts(config)
        if tts.num_speakers != 103:
            raise ValueError("Unexpected speaker count")
        lock = Lock()

        def synthesize(row, text):
            spec = row["tts"]
            gen = sherpa.GenerationConfig()
            gen.sid = spec["sid"]
            gen.speed = spec["speed"]
            gen.silence_scale = spec["silenceScale"]
            with lock:
                audio = tts.generate(pronunciation(text), gen)
                pcm = np.array(audio.samples, dtype="<f4")
            if not pcm.size or not np.isfinite(pcm).all() or audio.sample_rate != 24000:
                raise ValueError("Invalid synthesized audio")
            raw = subprocess.check_output([
                "ffmpeg", "-nostdin", "-loglevel", "error", "-f", "f32le", "-ar", "24000",
                "-ac", "1", "-i", "pipe:0", "-ar", "16000", "-f", "s16le", "pipe:1",
            ], input=pcm.tobytes())
            return array.array("h", raw)

        yield synthesize
