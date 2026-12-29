"""Regenerate the checked-in Noto subset with fonttools[woff]. No build step required."""

import base64
import io
import re
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


def profile_punctuation(root, codepoints):
    font = TTFont(root / "build/fonts/NotoSansSC.woff2", recalcTimestamp=False)
    options = subset.Options()
    # Retain copyright, license text and URL in the derivative.
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    worker = subset.Subsetter(options=options)
    worker.populate(unicodes=codepoints)
    worker.subset(font)
    if set(font.getBestCmap()) != codepoints or "gvar" not in font:
        raise ValueError("Expected all punctuation and the original variable glyph data")
    # CSS pins this face to wght 400. Drop other weights' menu labels, but
    # keep the continuous axis, positioning, hinting and advance variations.
    font["fvar"].instances = []
    font["STAT"].table.AxisValueArray = None
    font["STAT"].table.AxisValueCount = 0
    font["name"].removeUnusedNames(font)
    family = "EWork Profile Punctuation"
    postscript = family.replace(" ", "")
    names = {1: family, 2: "Regular", 3: postscript, 4: family, 6: postscript}
    for name in font["name"].names:
        if name.nameID in names:
            name.string = names[name.nameID].encode(name.getEncoding())
    data = io.BytesIO()
    font.flavor = "woff2"
    font.save(data)
    return base64.b64encode(data.getvalue()).decode("ascii")


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    target = root / "packages/dsh-research-task-runtime/html-artifact.js"
    code = target.read_text(encoding="utf-8")
    descriptor = code.split("const RESEARCH_PROFILE_PUNCTUATION_DESCRIPTOR =", 1)[1].split("})", 1)[0]
    points = {int(codepoint, 16) for codepoint in re.findall(r"U\+([A-F0-9]+)", descriptor)}
    if points != set(map(ord, " +-/·−")):
        raise ValueError("Review updated punctuation ranges before regenerating the face")
    encoded = profile_punctuation(root, points)
    output, count = re.subn(
        r"const RESEARCH_PROFILE_PUNCTUATION_WOFF2 = '[a-zA-Z0-9+/=]+'",
        f"const RESEARCH_PROFILE_PUNCTUATION_WOFF2 = '{encoded}'",
        code,
    )
    if count != 1:
        raise ValueError("Missing or ambiguous punctuation subset")
    if code != output:
        target.write_text(output, encoding="utf-8")
