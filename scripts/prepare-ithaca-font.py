"""Regenerate the checked-in UI face, not needed at build time.
Usage: python scripts/prepare-ithaca-font.py path/to/fusion-pixel-12px-monospaced-zh_hans.ttf.woff2
Requires fonttools[woff]. Use the release and license noted in docs/ithaca-game.md.
"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

# Nine rows per figure, one byte per row. A square 5 and a tailed 7 keep the
# energy costs distinct in the small flags, with fixed advances for the timer.
figures = {
    "0": [0x3E, 0x7F, 0x63, 0x63, 0x63, 0x63, 0x63, 0x7F, 0x3E],
    "1": [0x0C, 0x1C, 0x3C, 0x0C, 0x0C, 0x0C, 0x0C, 0x3F, 0x3F],
    "2": [0x3E, 0x7F, 0x63, 0x03, 0x0E, 0x38, 0x60, 0x7F, 0x7F],
    "3": [0x7E, 0x7F, 0x03, 0x06, 0x1C, 0x06, 0x03, 0x7F, 0x7E],
    "4": [0x06, 0x0E, 0x1E, 0x36, 0x66, 0x7F, 0x7F, 0x06, 0x06],
    "5": [0x7F, 0x7F, 0x60, 0x7E, 0x7F, 0x03, 0x03, 0x7F, 0x7E],
    "6": [0x1E, 0x3E, 0x60, 0x7E, 0x7F, 0x63, 0x63, 0x7F, 0x3E],
    "7": [0x7F, 0x7F, 0x63, 0x06, 0x0C, 0x18, 0x18, 0x18, 0x18],
    "8": [0x3E, 0x7F, 0x63, 0x63, 0x3E, 0x63, 0x63, 0x7F, 0x3E],
    "9": [0x3E, 0x7F, 0x63, 0x63, 0x7F, 0x3F, 0x03, 0x3E, 0x3C],
    ":": [0, 3, 3, 0, 0, 0, 3, 3, 0],
    ".": [0, 0, 0, 0, 0, 0, 0, 3, 3],
}


def engrave(font, char, rows):
    pen = TTGlyphPen(None)
    width = 7 if char.isdigit() else 2
    margin = 50 if width == 7 else 150
    # Remove shared edges so the rasterizer never leaves seams inside a stroke.
    edges = {}
    for row, mask in enumerate(rows):
        for column, bit in enumerate(format(mask, f"0{width}b")):
            if bit == "0":
                continue
            x, y = margin + column * 100, 800 - row * 100
            corners = [(x, y), (x + 100, y), (x + 100, y - 100), (x, y - 100)]
            for a, b in zip(corners, corners[1:] + corners[:1]):
                if (b, a) in edges:
                    del edges[b, a]
                else:
                    edges[a, b] = True
    while edges:
        first, point = next(iter(edges))
        del edges[first, point]
        pen.moveTo(first)
        while point != first:
            pen.lineTo(point)
            end = next(b for a, b in edges if a == point)
            del edges[point, end]
            point = end
        pen.closePath()
    name = font.getBestCmap()[ord(char)]
    font["glyf"][name] = pen.glyph()
    font["hmtx"][name] = (width * 100 + margin * 2, margin)


root = Path(__file__).resolve().parents[1]
src = root / "src/preload/ithaca"
source = "".join(p.read_text() for p in sorted(src.glob("*.js")))
characters = set(re.findall(r"[\u3400-\u9fff]", source))
characters.update("，。、！？：；（）“”·×《》　【】「」—–＋／％－→←…")
characters.update(chr(n) for n in range(32, 127))
font = TTFont(sys.argv[1], recalcTimestamp=False)
if font["head"].unitsPerEm != 1200:
    raise ValueError("Expected Fusion Pixel 12px")
options = subset.Options()
options.hinting = False
options.layout_features = []
sub = subset.Subsetter(options=options)
sub.populate(text="".join(sorted(characters)))
sub.subset(font)
missing = characters.difference(map(chr, font.getBestCmap()))
if missing:
    raise ValueError(f"Missing glyphs: {sorted(missing)}")
for tag in ("vhea", "vmtx", "GSUB", "GPOS", "GDEF"):
    if tag in font:
        del font[tag]
for digit, rows in figures.items():
    engrave(font, digit, rows)
font["name"].names = []
for key, value in {
    0: "Copyright (c) 2022, TakWolf (https://takwolf.com).",
    1: "Ithaca Display",
    2: "Regular",
    3: "Ithaca Display 2.0",
    4: "Ithaca Display",
    5: "Version 2.0",
    6: "IthacaDisplay",
    10: "Simplified Chinese subset of Fusion Pixel 12px with original combat figures for Ithaca.",
    13: (root / "build/fonts/ithaca/FusionPixel-OFL.txt").read_text(),
    14: "https://openfontlicense.org",
}.items():
    font["name"].setName(value, key, 3, 1, 0x409)
font.flavor = "woff2"
font.save(src / "ithaca-display.woff2")
