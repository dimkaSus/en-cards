#!/usr/bin/env python3
"""Генерация иконок приложения: 512, 192, 180 из одного макета (Pillow)."""

import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "icons")
BG = "#1F5C3D"
INK = "#F4F1EA"
FONT_CANDIDATES = [
    "/home/hermes/browserlibs/root/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "/home/hermes/.hermes/skills/design/canvas-design/canvas-fonts/IBMPlexSerif-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Georgia Bold.ttf",
]


def pick_font(size):
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            return ImageFont.truetype(path, size), path
    raise SystemExit("не найден шрифт с засечками: " + ", ".join(FONT_CANDIDATES))


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    size = 512
    img = Image.new("RGB", (size, size), BG)
    draw = ImageDraw.Draw(img)
    font, path = pick_font(280)
    text = "Aa"
    box = draw.textbbox((0, 0), text, font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    x = (size - w) / 2 - box[0]
    y = (size - h) / 2 - box[1] - 6
    draw.text((x, y), text, font=font, fill=INK)
    img.save(os.path.join(OUT_DIR, "icon-512.png"), optimize=True)
    for target in (192, 180):
        img.resize((target, target), Image.LANCZOS).save(
            os.path.join(OUT_DIR, f"icon-{target}.png"), optimize=True
        )
    print(f"иконки готовы ({os.path.basename(path)}): 512, 192, 180 → {OUT_DIR}")


if __name__ == "__main__":
    main()
