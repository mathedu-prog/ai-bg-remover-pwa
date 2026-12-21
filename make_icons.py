#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
make_icons.py — 自動生成 PWA 所需的全部 PNG 圖示（需要 Pillow：pip install pillow）

產出（皆輸出到與本腳本同層的目錄）：
  icon-192.png            192x192  一般圖示（圓角、透明邊角）
  icon-512.png            512x512  一般圖示（圓角、透明邊角）
  icon-maskable-512.png   512x512  maskable（滿版不透明，主體縮在 80% 安全區內）
  apple-touch-icon.png    180x180  iOS 主畫面圖示（滿版不透明，iOS 會自行裁圓角）
  favicon-32.png          32x32    瀏覽器分頁小圖示

視覺：深色漸層底 + 極簡白色線條（相框 + 人像輪廓 + 半邊透明棋盤格 + 星芒），
線寬與圓角比例比照介面的 Lucide 1.8px 線條風。
用法：python3 make_icons.py
"""
import os
from PIL import Image, ImageDraw

SS = 4  # 超取樣倍率，縮小後邊緣更平滑
HERE = os.path.dirname(os.path.abspath(__file__))


def gradient(size, c1, c2):
    """建立左上→右下的對角線漸層底圖。"""
    img = Image.new("RGB", (size, size), c1)
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2.0 * (size - 1))
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))
    return img


def glyph(size, scale):
    """在 size×size 的透明畫布上，繪製置中的線條圖樣（scale=主體占畫布比例）。"""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    g = size * scale                      # 主體邊長
    x0 = (size - g) / 2
    y0 = (size - g) / 2
    sw = max(2, round(g * 0.052))         # 線寬（比照 1.8/24 比例略放粗，小尺寸才清楚）
    r = g * 0.16                          # 相框圓角
    white = (255, 255, 255, 255)

    # 1) 左半邊透明棋盤格（以遮罩限制在相框內的左半部）
    chk = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cd = ImageDraw.Draw(chk)
    cell = g / 8
    for i in range(8):
        for j in range(8):
            if (i + j) % 2 == 0:
                cd.rectangle(
                    [x0 + i * cell, y0 + j * cell, x0 + (i + 1) * cell, y0 + (j + 1) * cell],
                    fill=(255, 255, 255, 46),
                )
    mask = Image.new("L", (size, size), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([x0, y0, x0 + g, y0 + g], radius=r, fill=255)
    md.rectangle([x0 + g / 2, y0, x0 + g, y0 + g], fill=0)  # 只保留左半
    layer.paste(chk, (0, 0), mask)

    # 2) 相框
    d.rounded_rectangle([x0, y0, x0 + g, y0 + g], radius=r, outline=white, width=sw)

    # 3) 人像：頭（圓）＋肩（弧）
    cx = x0 + g / 2
    head_r = g * 0.14
    head_cy = y0 + g * 0.40
    d.ellipse([cx - head_r, head_cy - head_r, cx + head_r, head_cy + head_r], outline=white, width=sw)
    sh_w = g * 0.36
    sh_top = y0 + g * 0.64
    d.arc([cx - sh_w, sh_top, cx + sh_w, sh_top + sh_w * 1.5], start=180, end=360, fill=white, width=sw)

    # 4) 右上角星芒（四尖星，以多邊形外框描線）
    sx, sy, sr = x0 + g * 0.80, y0 + g * 0.20, g * 0.085
    star = [(sx, sy - sr * 1.5), (sx + sr * 0.4, sy - sr * 0.4), (sx + sr * 1.5, sy),
            (sx + sr * 0.4, sy + sr * 0.4), (sx, sy + sr * 1.5), (sx - sr * 0.4, sy + sr * 0.4),
            (sx - sr * 1.5, sy), (sx - sr * 0.4, sy - sr * 0.4)]
    d.line(star + [star[0]], fill=white, width=max(2, sw // 2), joint="curve")
    return layer


def render(out_px, scale, rounded, name):
    big = out_px * SS
    bg = gradient(big, (30, 27, 75), (91, 58, 211)).convert("RGBA")  # 深靛 → 紫
    bg.alpha_composite(glyph(big, scale))
    if rounded:  # 一般圖示：加圓角並讓四角透明
        m = Image.new("L", (big, big), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, big - 1, big - 1], radius=int(big * 0.225), fill=255)
        bg.putalpha(m)
    img = bg.resize((out_px, out_px), Image.LANCZOS)
    img.save(os.path.join(HERE, name), optimize=True)
    print("✔", name, img.size)


if __name__ == "__main__":
    render(192, 0.62, True, "icon-192.png")
    render(512, 0.62, True, "icon-512.png")
    render(512, 0.46, False, "icon-maskable-512.png")   # maskable：主體縮進中央 80% 安全區
    render(180, 0.58, False, "apple-touch-icon.png")
    render(32, 0.70, True, "favicon-32.png")
