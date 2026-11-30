#!/usr/bin/env python3
"""Render the promo clip for dsh-privacy-mode.

Every frame is drawn with Pillow, then piped to ffmpeg. The mock UI is deliberately
schematic: it shows the three planes the plugin actually moves (plugin rows, the
workspace tree, the conversation) rather than pretending to be a screen recording.

Usage:
  python render-promo.py --out ../promo.mp4 [--cover ../cover.png] [--frames DIR]
"""
import argparse
import math
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1920, 1080, 30
DURATION = 26.0

BG = (13, 15, 21)
BG2 = (18, 21, 29)
PANEL = (23, 27, 37)
PANEL2 = (30, 35, 47)
LINE = (40, 46, 60)
TEXT = (232, 235, 244)
SUB = (152, 162, 184)
ACCENT = (108, 140, 255)
VIOLET = (167, 139, 250)
GREEN = (94, 214, 164)
RED = (255, 128, 120)

FONT_DIR = "C:/Windows/Fonts"
REGULAR = os.path.join(FONT_DIR, "msyh.ttc")
BOLD = os.path.join(FONT_DIR, "msyhbd.ttc")
MONO = os.path.join(FONT_DIR, "consola.ttf")

_fonts = {}


def font(path, size):
    key = (path, size)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(path, size)
    return _fonts[key]


def clamp(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, v))


def ease(t):
    t = clamp(t)
    return 1 - (1 - t) ** 3


def ease_io(t):
    t = clamp(t)
    return 0.5 - math.cos(math.pi * t) / 2


def lerp(a, b, t):
    return a + (b - a) * t


def rr(d, box, r=18, fill=None, outline=None, width=2):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width if outline is not None else 0)


def txt(d, xy, s, f, fill=TEXT, anchor="la"):
    d.text(xy, s, font=f, fill=fill, anchor=anchor)


def shield(d, cx, cy, size, color, width=3):
    pts = [
        (cx, cy - size),
        (cx + size * 0.74, cy - size * 0.56),
        (cx + size * 0.74, cy + size * 0.12),
        (cx, cy + size),
        (cx - size * 0.74, cy + size * 0.12),
        (cx - size * 0.74, cy - size * 0.56),
    ]
    d.line(pts + [pts[0]], fill=color, width=width, joint="curve")


def gear(d, cx, cy, r, color, width=2):
    d.ellipse([cx - r * 0.42, cy - r * 0.42, cx + r * 0.42, cy + r * 0.42], outline=color, width=width)
    for i in range(8):
        a = i * math.pi / 4
        d.line(
            [cx + math.cos(a) * r * 0.62, cy + math.sin(a) * r * 0.62,
             cx + math.cos(a) * r, cy + math.sin(a) * r],
            fill=color, width=width,
        )


def ripple(layer_size, cx, cy, radius, alpha):
    layer = Image.new("RGBA", layer_size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], outline=(*ACCENT, alpha), width=4)
    return layer


def cursor(img, x, y, scale=1.0):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    s = 26 * scale
    pts = [(x, y), (x, y + s), (x + s * 0.28, y + s * 0.74), (x + s * 0.5, y + s * 1.08), (x + s * 0.66, y + s * 0.98), (x + s * 0.46, y + s * 0.66), (x + s * 0.8, y + s * 0.62)]
    d.polygon(pts, fill=(255, 255, 255, 235), outline=(20, 22, 30, 255))
    img.alpha_composite(layer)


# ---------------------------------------------------------------- mock app state

class App:
    """Everything the mock shell draws, as fractions between the two modes."""

    def __init__(self):
        self.mode = "normal"          # normal | private
        self.groups = 0.0             # 0 flat list, 1 grouped list
        self.chip_private = False
        self.frost = 0.0              # 0..1 blur amount
        self.dialog = 0.0             # 0..1 password dialog visibility
        self.pin_len = 0
        self.hidden = 0.0             # row fade when a chat turns private
        self.flash = 0.0


SIDEBAR = (90, 214, 566, 1026)
MAIN = (598, 214, 1830, 1026)


def draw_sidebar(img, d, app):
    x0, y0, x1, y1 = SIDEBAR
    rr(d, SIDEBAR, 26, fill=PANEL, outline=LINE, width=2)
    txt(d, (x0 + 30, y0 + 26), "DSH", font(MONO, 26), SUB)
    txt(d, (x0 + 26, y0 + 70), "工作区", font(BOLD, 34), TEXT)

    rows = [
        ("dsh-privacymode", "3 个对话", False),
        ("Minecraft", "12 个对话", True),
        ("微信会话", "8 个对话", True),
        ("pixiv", "5 个对话", True),
        ("default-workspace", "15 个对话", False),
    ]

    y = y0 + 132
    if app.groups > 0.02:
        grouped = Image.new("RGBA", img.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(grouped)
        gy = y0 + 132
        alpha = int(255 * clamp(app.groups))
        for title, items, tone in (
            ("常规工作区", [("dsh-privacymode", "3 个对话"), ("default-workspace", "15 个对话")], SUB),
            ("隐私工作区", [("Minecraft", "12 个对话"), ("微信会话", "8 个对话"), ("pixiv", "5 个对话")], ACCENT),
        ):
            gd.polygon([(x0 + 34, gy + 8), (x0 + 50, gy + 8), (x0 + 42, gy + 20)], fill=(*tone, alpha))
            gd.text((x0 + 62, gy - 2), title, font=font(BOLD, 26), fill=(*tone, alpha))
            gy += 40
            for name, sub in items:
                rr(gd, (x0 + 30, gy - 6, x1 - 24, gy + 56), 14, fill=(*PANEL2, int(alpha * 0.85)))
                gd.text((x0 + 48, gy + 4), name, font=font(REGULAR, 26), fill=(*TEXT, alpha))
                gd.text((x0 + 48, gy + 30), sub, font=font(REGULAR, 18), fill=(*SUB, alpha))
                gy += 66
            gy += 12
        img.alpha_composite(grouped)
    else:
        for i, (name, sub, private) in enumerate(rows):
            rr(d, (x0 + 18, y, x1 - 18, y + 74), 16, fill=PANEL2 if i % 2 == 0 else (26, 30, 41))
            txt(d, (x0 + 40, y + 16), name, font(REGULAR, 28), TEXT if not private else SUB)
            txt(d, (x0 + 40, y + 46), sub, font(REGULAR, 20), SUB)
            if private:
                d.ellipse([x1 - 58, y + 28, x1 - 38, y + 48], fill=RED)
            y += 82

    # footer: shield toggle, and the gear that only exists in PRIVATE
    rr(d, (x0 + 20, y1 - 92, x0 + 84, y1 - 28), 18, fill=(ACCENT if app.mode == "private" else PANEL2))
    shield(d, x0 + 52, y1 - 60, 15, (255, 255, 255) if app.mode == "private" else SUB, 3)
    if app.mode == "private" and app.groups > 0.5:
        rr(d, (x0 + 94, y1 - 92, x0 + 158, y1 - 28), 18, fill=PANEL2, outline=ACCENT, width=2)
        gear(d, x0 + 126, y1 - 60, 14, ACCENT, 3)


def draw_main(img, d, app):
    x0, y0, x1, y1 = MAIN
    rr(d, MAIN, 26, fill=PANEL, outline=LINE, width=2)
    txt(d, (x0 + 34, y0 + 26), "隐私模式 · 说明文档", font(BOLD, 30), TEXT)
    txt(d, (x0 + 34, y0 + 68), "microsoft/msyh · 2026-11-30", font(REGULAR, 20), SUB)

    body = Image.new("RGBA", img.size, (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    yy = y0 + 126
    for line, tone in (
        ("这是一个关于上班摸鱼的对话。", TEXT),
        ("左边挂着三个插件，右边写着任务清单。", SUB),
        ("如果同事走过来看一眼屏幕，全都被看见。", SUB),
    ):
        rr(bd, (x0 + 34, yy, x1 - 34, yy + 52), 12, fill=PANEL2)
        bd.text((x0 + 56, yy + 12), line, font=font(REGULAR, 26), fill=(*tone, 255))
        yy += 66

    yy += 10
    rr(bd, (x0 + 34, yy, x0 + 520, yy + 150), 16, fill=(28, 33, 46, 255))
    bd.text((x0 + 56, yy + 18), "待办", font=font(BOLD, 24), fill=(*ACCENT, 255))
    bd.text((x0 + 56, yy + 56), "· 周五前交周报", font=font(REGULAR, 24), fill=(*TEXT, 255))
    bd.text((x0 + 56, yy + 92), "· 别让老板看到这个窗口", font=font(REGULAR, 24), fill=(*SUB, 255))

    # composer with the per-chat chip
    cy = y1 - 150
    rr(bd, (x0 + 34, cy, x1 - 34, y1 - 30), 22, fill=(20, 24, 33, 255), outline=LINE, width=2)
    bd.text((x0 + 60, cy + 26), "继续写周报…", font=font(REGULAR, 26), fill=(*SUB, 255))
    chip_w = 214
    chip_x = x0 + 60
    chip_y = cy + 74
    if app.chip_private:
        rr(bd, (chip_x, chip_y, chip_x + chip_w, chip_y + 46), 23, fill=(*ACCENT, 255))
        bd.ellipse([chip_x + 20, chip_y + 18, chip_x + 30, chip_y + 28], fill=(255, 255, 255, 255))
        bd.text((chip_x + 42, chip_y + 10), "隐私对话", font=font(BOLD, 22), fill=(255, 255, 255, 255))
    else:
        rr(bd, (chip_x, chip_y, chip_x + chip_w, chip_y + 46), 23, outline=(70, 78, 96, 255), width=2)
        bd.ellipse([chip_x + 20, chip_y + 18, chip_x + 30, chip_y + 28], fill=(*SUB, 255))
        bd.text((chip_x + 42, chip_y + 10), "常规对话", font=font(REGULAR, 22), fill=(*SUB, 255))

    if app.frost > 0.02:
        blurred = body.filter(ImageFilter.GaussianBlur(radius=18 * app.frost))
        img.alpha_composite(blurred)
        veil = Image.new("RGBA", img.size, (0, 0, 0, 0))
        vd = ImageDraw.Draw(veil)
        vd.rounded_rectangle(MAIN, radius=26, fill=(10, 12, 18, int(120 * app.frost)))
        img.alpha_composite(veil)
        card = Image.new("RGBA", img.size, (0, 0, 0, 0))
        cd = ImageDraw.Draw(card)
        cx0, cy0 = x1 - 640, y1 - 300
        cd.rounded_rectangle([cx0, cy0, x1 - 40, cy0 + 88], radius=18, fill=(24, 28, 39, int(252 * app.frost)), outline=(*LINE, int(255 * app.frost)), width=2)
        cd.text((cx0 + 26, cy0 + 16), "隐私对话 · 已磨砂遮挡", font=font(BOLD, 24), fill=(*TEXT, int(255 * app.frost)))
        cd.rounded_rectangle([cx0 + 366, cy0 + 22, x1 - 62, cy0 + 66], radius=14, fill=(*ACCENT, int(255 * app.frost)))
        cd.text((cx0 + 394, cy0 + 30), "恢复显示", font=font(REGULAR, 22), fill=(255, 255, 255, int(255 * app.frost)))
        img.alpha_composite(card)
    else:
        img.alpha_composite(body)

    if app.dialog > 0.02:
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        a = int(200 * app.dialog)
        ld.rectangle([0, 0, W, H], fill=(6, 8, 12, a))
        bw, bh = 780, 420
        bx, by = (W - bw) // 2, (H - bh) // 2
        ld.rounded_rectangle([bx, by, bx + bw, by + bh], radius=28, fill=(26, 30, 41, int(255 * app.dialog)), outline=(*LINE, 255), width=2)
        ld.text((bx + 40, by + 34), "进入隐私模式", font=font(BOLD, 34), fill=(*TEXT, int(255 * app.dialog)))
        ld.text((bx + 40, by + 88), "输入密码，或用 Windows Hello / Touch ID", font=font(REGULAR, 22), fill=(*SUB, int(255 * app.dialog)))
        ld.rounded_rectangle([bx + 40, by + 140, bx + bw - 40, by + 210], radius=16, fill=(18, 22, 31, int(255 * app.dialog)), outline=(*LINE, 255), width=2)
        for i in range(app.pin_len):
            ld.ellipse([bx + 64 + i * 34, by + 166, bx + 84 + i * 34, by + 186], fill=(*TEXT, int(255 * app.dialog)))
        ld.rounded_rectangle([bx + 40, by + 250, bx + 300, by + 316], radius=16, fill=(*ACCENT, int(255 * app.dialog)))
        ld.text((bx + 96, by + 268), "确认", font=font(BOLD, 26), fill=(255, 255, 255, int(255 * app.dialog)))
        ld.rounded_rectangle([bx + 320, by + 250, bx + 620, by + 316], radius=16, fill=(30, 35, 47, int(255 * app.dialog)), outline=(*LINE, 255), width=2)
        ld.text((bx + 372, by + 268), "用指纹解锁", font=font(REGULAR, 24), fill=(*TEXT, int(255 * app.dialog)))
        ld.text((bx + 40, by + 344), "忘记密码？用电脑 PIN 找回", font=font(REGULAR, 20), fill=(*SUB, int(255 * app.dialog)))
        img.alpha_composite(layer)


def draw_caption(img, kicker, title, sub, alpha=1.0):
    """A solid band, drawn last, so the mock UI can never bleed into the copy."""
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    a = int(255 * clamp(alpha))
    d.rectangle([0, 0, W, 196], fill=(*BG, a))
    d.line([(0, 196), (W, 196)], fill=(*LINE, a), width=2)
    d.text((90, 34), kicker, font=font(BOLD, 22), fill=(*ACCENT, a))
    d.text((90, 66), title, font=font(BOLD, 40), fill=(*TEXT, a))
    if sub:
        d.text((90, 128), sub, font=font(REGULAR, 22), fill=(*SUB, a))
    img.alpha_composite(layer)


# ---------------------------------------------------------------- scenes

def base_frame():
    img = Image.new("RGBA", (W, H), (*BG, 255))
    d = ImageDraw.Draw(img)
    for y in range(0, H, 4):
        shade = 1 - 0.35 * (y / H)
        d.line([(0, y), (W, y)], fill=(int(BG[0] * shade + 2), int(BG[1] * shade + 2), int(BG[2] * shade + 4), 255), width=4)
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([-300, -420, 900, 480], fill=(*ACCENT, 26))
    gd.ellipse([W - 700, H - 520, W + 260, H + 200], fill=(*VIOLET, 20))
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(60)))
    return img


def scene_title(img, t):
    d = ImageDraw.Draw(img)
    p = ease(t / 1.0)
    size = 26 + 26 * p
    shield(d, W // 2, 330, 96 * (0.9 + 0.1 * p), ACCENT, 6)
    a = int(255 * clamp((t - 0.25) / 0.6))
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.text((W // 2, 500), "dsh-privacy-mode", font=font(BOLD, 96), fill=(*TEXT, a), anchor="ma")
    ld.text((W // 2, 620), "DSH 隐私模式 · 非对称可见性", font=font(REGULAR, 40), fill=(*SUB, a), anchor="ma")
    if t > 1.2:
        a2 = int(255 * clamp((t - 1.2) / 0.7))
        ld.text((W // 2, 716), "NORMAL 之下，被标记为隐私的东西根本不存在", font=font(BOLD, 30), fill=(*ACCENT, a2), anchor="ma")
    img.alpha_composite(layer)


def scene_problem(img, t, app):
    draw_sidebar(img, ImageDraw.Draw(img), app)
    draw_main(img, ImageDraw.Draw(img), app)
    draw_caption(img, "01 问题", "普通模式下，一切都摊在桌面上", "插件行、工作区、对话——谁路过都能看见")


SHIELD_POINT = (142, 966)


def moving_cursor(img, t, start, end, span=0.9):
    """Cursor glides to a target, then a click ripple fires at the end of the span.

    Drawn after the mock UI so the pointer is never painted over by the panels.
    """
    p = ease(t / span)
    x = lerp(start[0], end[0], p)
    y = lerp(start[1], end[1], p)
    if span <= t <= span + 0.45:
        k = (t - span) / 0.45
        img.alpha_composite(ripple(img.size, end[0], end[1], 16 + 90 * k, int(200 * (1 - k))))
    cursor(img, x, y)


def with_cursor(img, t, start, end, draw_scene, span=0.9):
    draw_scene()
    if t <= span + 0.45:
        moving_cursor(img, t, start, end, span)


def scene_switch(img, t, app):
    def draw():
        if t > 1.05:
            app.dialog = clamp((t - 1.05) / 0.5)
            app.pin_len = min(4, int(max(0, t - 1.5) * 5))
        if t > 3.0:
            app.dialog = 0.0
            app.mode = "private"
            app.groups = clamp((t - 3.0) / 1.0)
            app.flash = clamp(1 - (t - 3.0) / 0.45)
        draw_sidebar(img, ImageDraw.Draw(img), app)
        draw_main(img, ImageDraw.Draw(img), app)
        draw_caption(img, "02 进入", "盾牌 → 密码（或系统指纹）", "进去之后，侧栏自动分成常规工作区 / 隐私工作区")
        if app.flash > 0.02:
            layer = Image.new("RGBA", img.size, (*ACCENT, int(70 * app.flash)))
            img.alpha_composite(layer)

    with_cursor(img, t, (900, 640), SHIELD_POINT, draw)


CHIP_POINT = (766, 922)


def scene_per_chat(img, t, app):
    def draw():
        if t > 1.05:
            app.chip_private = True
        if t > 1.7:
            app.frost = clamp((t - 1.7) / 0.8)
        draw_sidebar(img, ImageDraw.Draw(img), app)
        draw_main(img, ImageDraw.Draw(img), app)
        draw_caption(img, "03 单对话隐私", "输入框下的按钮，只作用于这一段对话", "标记后：从工作区树消失，内容留在磨砂后面")

    with_cursor(img, t, (1420, 560), CHIP_POINT, draw, span=0.85)


def scene_exit(img, t, app):
    def draw():
        if t > 0.85:
            app.frost = clamp(1 - (t - 0.85) / 0.7)
        if t > 1.7:
            app.groups = clamp(1 - (t - 1.7) / 0.8)
            app.mode = "normal" if t > 2.1 else app.mode
        if t > 2.1:
            app.chip_private = False
        draw_sidebar(img, ImageDraw.Draw(img), app)
        draw_main(img, ImageDraw.Draw(img), app)
        draw_caption(img, "04 退出", "再点一次盾牌，一切复原", "会话只被归档，从来没有被删除")

    with_cursor(img, t, (1200, 600), SHIELD_POINT, draw, span=0.8)
    draw_main(img, ImageDraw.Draw(img), app)
    draw_caption(img, "04 退出", "再点一次盾牌，一切复原", "会话只被归档，从来没有被删除")


def scene_outro(img, t):
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    a = int(255 * clamp(t / 0.8))
    d.text((W // 2, 250), "装一次，藏得干净", font=font(BOLD, 68), fill=(*TEXT, a), anchor="ma")
    d.text((W // 2, 340), "MIT 开源 · 本地运行 · 无网络请求 · 无遥测", font=font(REGULAR, 28), fill=(*SUB, a), anchor="ma")

    box = [W // 2 - 640, 430, W // 2 + 640, 560]
    d.rounded_rectangle(box, radius=20, fill=(20, 24, 33, a), outline=(*LINE, a), width=2)
    d.text((box[0] + 30, box[1] + 26), 'plugin_manager install_bundle {"target": "github:huiyaoxingkong/dsh-privacy-mode#path:dsh-privacy-mode"}', font=font(MONO, 24), fill=(*TEXT, a))
    d.text((box[0] + 30, box[1] + 76), "或 设置 → 插件 → Discover → 添加索引源", font=font(REGULAR, 22), fill=(*SUB, a))

    d.text((W // 2, 640), "github.com/huiyaoxingkong/dsh-privacy-mode", font=font(MONO, 28), fill=(*ACCENT, a), anchor="ma")
    d.text((W // 2, 690), "huiyaoxingkong.github.io/dsh-privacy-mode/index.json", font=font(MONO, 24), fill=(*SUB, a), anchor="ma")

    shield(d, W // 2, 820, 54, ACCENT, 5)
    d.text((W // 2, 900), "dsh-privacy-mode", font=font(BOLD, 34), fill=(*TEXT, int(255 * clamp((t - 0.3) / 0.8))), anchor="ma")
    img.alpha_composite(layer)


SCENES = [
    (0.0, 3.2, "title"),
    (3.2, 7.0, "problem"),
    (7.0, 11.6, "switch"),
    (11.6, 16.4, "per_chat"),
    (16.4, 20.8, "exit"),
    (20.8, DURATION, "outro"),
]


def render_frame(index):
    t = index / FPS
    app = App()
    img = base_frame()
    for start, end, name in SCENES:
        if start <= t < end:
            local = t - start
            if name == "title":
                scene_title(img, local)
            elif name == "problem":
                scene_problem(img, local, app)
            elif name == "switch":
                scene_switch(img, local, app)
            elif name == "per_chat":
                app.mode = "private"
                app.groups = 1.0
                scene_per_chat(img, local, app)
            elif name == "exit":
                app.groups = 1.0
                app.mode = "private"
                scene_exit(img, local, app)
            else:
                scene_outro(img, local)
            break
    return img.convert("RGB")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="../promo.mp4")
    parser.add_argument("--cover", default="../cover.png")
    parser.add_argument("--frames", default=None)
    parser.add_argument("--ffmpeg", default=shutil.which("ffmpeg") or r"D:\Program Files\oopz\ffmpeg.exe")
    parser.add_argument("--still", type=float, default=None, help="render one frame at this second and exit")
    args = parser.parse_args()

    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.abspath(os.path.join(here, args.out))
    cover = os.path.abspath(os.path.join(here, args.cover))

    if args.still is not None:
        frame = render_frame(int(args.still * FPS))
        frame.save(out)
        print(f"still -> {out}")
        return

    total = int(DURATION * FPS)
    frame_dir = args.frames or tempfile.mkdtemp(prefix="promo-")
    os.makedirs(frame_dir, exist_ok=True)
    for index in range(total):
        render_frame(index).save(os.path.join(frame_dir, f"f{index:05d}.png"))
        if index % 60 == 0:
            print(f"frame {index}/{total}", flush=True)

    ffmpeg = args.ffmpeg
    if not os.path.isfile(ffmpeg) and shutil.which("ffmpeg"):
        ffmpeg = shutil.which("ffmpeg")
    cmd = [
        ffmpeg, "-y", "-framerate", str(FPS), "-i", os.path.join(frame_dir, "f%05d.png"),
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", out,
    ]
    print(" ".join(cmd))
    subprocess.run(cmd, check=True)

    # Cover: the title screen plus one line of copy.
    cover_img = render_frame(int(1.9 * FPS))
    cover_img.save(cover)
    print(f"video -> {out}\ncover -> {cover}")
    if args.frames is None:
        shutil.rmtree(frame_dir, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
