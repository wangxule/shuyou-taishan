from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "avatar-cloak-motion-sheet.png"
items = [
    ("app-shots/02-third-idle-visible.png", "App · third-person Idle", "泰纹章披风 · 9x12 verlet · Spine2 anchors"),
    ("app-shots/07-third-run.png", "App · third-person Run", "跑步拖尾 (_trailA = min(6, .65 x speed)) · 逐帧步进"),
    ("shots/03-run.png", "Preview · Run 5.0 m/s", "披风后摆 · behind 0.60 m (idle 0.31)"),
    ("shots/11b-cloak-turn-end.png", "Turn · 180° end (back view)", "cloak swings sideways on yaw · behind .41 m · max|lat| .24-.31 m · settles <.2"),
    ("shots/12-cloak-jump-apex.png", "Jump · apex (root y 1.26 m)", "ground clamp skipped while airborne · hem 0.40 -> 1.35 m"),
    ("app-shots/06-third-walk.png", "App · third-person Walk", "speed 2.2 m/s · behind 0.28 m · no torso penetration"),
]

W, H = 640, 400
CAP = 62
PAD = 20
TOP = 98
cols, rows = 3, 2
SHEET_W = cols * W + (cols + 1) * PAD
SHEET_H = TOP + rows * (H + CAP) + (rows - 1) * 14 + PAD
sheet = Image.new("RGB", (SHEET_W, SHEET_H), "#11181b")
d = ImageDraw.Draw(sheet)

def font(size, bold=False):
    for p in (r"C:\\Windows\\Fonts\\msyhbd.ttc" if bold else r"C:\\Windows\\Fonts\\msyh.ttc", r"C:\\Windows\\Fonts\\arial.ttf"):
        try:
            return ImageFont.truetype(p, size)
        except Exception:
            pass
    return ImageFont.load_default()

f_title = font(30, True)
f_sub = font(14)
f_cap = font(19, True)
f_cap2 = font(13)

d.text((PAD, 16), "披风回补 · 动效验证 — Babylon CloakSimulation", font=f_title, fill="#f2d98b")
d.text((PAD, 55), "9x12 verlet · 108 pts · Spine2 anchors · torso capsule · 逐帧 onBeforeRender · 调亮松绿+金 泰纹章", font=f_sub, fill="#9fb3ad")

for i, (rel, title, sub) in enumerate(items):
    r, c = divmod(i, cols)
    x = PAD + c * (W + PAD)
    y = TOP + r * (H + CAP + 14)
    im = Image.open(ROOT / rel).convert("RGB").resize((W, H), Image.LANCZOS)
    sheet.paste(im, (x, y))
    d.rectangle([x, y + H, x + W, y + H + CAP], fill="#162226")
    d.text((x + 14, y + H + 8), title, font=f_cap, fill="#eaf4ef")
    d.text((x + 14, y + H + 35), sub, font=f_cap2, fill="#91a8a1")

sheet.save(OUT, optimize=True)
print("wrote", OUT, sheet.size)
