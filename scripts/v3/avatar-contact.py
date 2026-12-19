from PIL import Image, ImageDraw, ImageFont
import os
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
shots = os.path.join(root, 'docs', 'v2', 'screenshots')
items = [
    ('m11-avatar-idle-standing-1440.png', '01  站立 · IDLE · 0.00 m/s'),
    ('m11-avatar-walk-1440.png', '02  行走 · WALK · 1.50 m/s · 披风'),
    ('m11-avatar-run-1440.png', '03  奔跑 · RUN · 5.60 m/s'),
    ('m11-avatar-steps-1440.png', '04  登阶 · STAIRS · 25.2° · 0.16 m 台阶吸附'),
    ('m11-avatar-slope-1440.png', '05  上坡 · SLOPE · 12° · timeScale 1.11'),
    ('m11-avatar-jump-1440.png', '06  跳跃 · JUMP · 腾空 0.9 m · 披风上扬'),
    ('m11-avatar-turn-left-1440.png', '07  左转 · TURN L · 90° 原地回旋 · 转身补偿'),
    ('m11-avatar-turn-right-1440.png', '08  右转 · TURN R · 90°'),
]
W, H = 720, 450
cols, rows = 3, 3
sheet = Image.new('RGB', (W * cols, H * rows), (14, 19, 23))
font = None
for fp in ['C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/simhei.ttf']:
    if os.path.exists(fp):
        try: font = ImageFont.truetype(fp, 17); break
        except Exception: pass
for i, (name, label) in enumerate(items):
    im = Image.open(os.path.join(shots, name)).convert('RGB').resize((W, H), Image.LANCZOS)
    x, y = (i % cols) * W, (i // cols) * H
    sheet.paste(im, (x, y))
    d = ImageDraw.Draw(sheet)
    d.rectangle([x, y + H - 38, x + W, y + H], fill=(12, 17, 21))
    d.text((x + 16, y + H - 30), label, fill=(236, 205, 152), font=font)
    d.rectangle([x, y, x + W - 1, y + H - 1], outline=(30, 40, 46))
out = os.path.join(shots, 'm11-avatar-contact-sheet.jpg')
sheet.save(out, quality=90)
print('contact sheet ->', out, sheet.size)