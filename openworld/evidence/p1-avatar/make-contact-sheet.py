from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHOTS = ROOT / "shots"
OUT = ROOT / "avatar-clip-contact-sheet.png"

items = [
    ("01-idle.png", "01  Idle", "11.67 s loop  ·  default idle clip"),
    ("02-walk.png", "02  Walk", "speed 1.35 m/s  ·  timeScale 0.90"),
    ("03-run.png", "03  Run", "speed 5.0 m/s  ·  timeScale 0.86"),
    ("04-walkslow.png", "04  WalkSlow", "speed 0.8 m/s  ·  timeScale 0.79"),
    ("05-runjog.png", "05  RunJog", "speed 3.4 m/s  ·  timeScale 1.18"),
    ("06-sprint-run.png", "06  Sprint -> Run clip", "speed 6.0 m/s  ·  timeScale 1.03"),
    ("07-turnleft.png", "07  TurnLeft", "one-shot 2.33 s  ·  manual playClip"),
    ("08-turnright.png", "08  TurnRight", "one-shot 2.17 s  ·  manual playClip"),
    ("09-jump.png", "09  Jump", "one-shot 1.60 s  ·  manual playClip"),
]

W, H = 640, 400
CAP = 64
PAD = 20
TOP = 86
cols, rows = 3, 3
SHEET_W = cols * W + (cols + 1) * PAD
SHEET_H = TOP + rows * (H + CAP) + (rows - 1) * 14 + PAD

sheet = Image.new("RGB", (SHEET_W, SHEET_H), "#11181b")
d = ImageDraw.Draw(sheet)

def font(size, bold=False):
    for p in (r"C:\Windows\Fonts\msyhbd.ttc" if bold else r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\arial.ttf"):
        try:
            return ImageFont.truetype(p, size)
        except Exception:
            pass
    return ImageFont.load_default()

f_title = font(30, True)
f_sub = font(15)
f_cap = font(19, True)
f_cap2 = font(13)

d.text((PAD, 18), "泰山行者 · 云阶 — Babylon AvatarVisual · 8 clips", font=f_title, fill="#f2d98b")
d.text((PAD + 660, 30), "task-95 · public/data/avatar/taishan-xingzhe.glb · 80 joints · 7,836 tris · Rocketbox MIT", font=f_sub, fill="#9fb3ad")

for i, (name, title, sub) in enumerate(items):
    r, c = divmod(i, cols)
    x = PAD + c * (W + PAD)
    y = TOP + r * (H + CAP + 14)
    im = Image.open(SHOTS / name).convert("RGB").resize((W, H), Image.LANCZOS)
    sheet.paste(im, (x, y))
    d.rectangle([x, y + H, x + W, y + H + CAP], fill="#162226")
    d.text((x + 14, y + H + 8), title, font=f_cap, fill="#eaf4ef")
    d.text((x + 14, y + H + 36), sub, font=f_cap2, fill="#91a8a1")

sheet.save(OUT, optimize=True)
print("wrote", OUT, sheet.size)
