import os
from PIL import Image, ImageDraw, ImageFont
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')
W, H = 384, 768
im = Image.new('RGB', (W, H), (150, 150, 142)); dr = ImageDraw.Draw(im)
dr.rectangle([8, 8, W - 9, H - 9], outline=(90, 92, 88), width=6)
f1 = ImageFont.truetype(r'C:\Windows\Fonts\STSONG.TTF', 46)
f2 = ImageFont.truetype(r'C:\Windows\Fonts\STKAITI.TTF', 40)
f3 = ImageFont.truetype(r'C:\Windows\Fonts\STSONG.TTF', 26)
for i, ch in enumerate('全國重點文物保護單位'):
    dr.text((W // 2 - 23, 26 + i * 50), ch, font=f1, fill=(40, 40, 38))
for i, ch in enumerate('紀泰山銘摩崖石刻'):
    dr.text((W // 2 - 80 + 0, 430 + i * 0), ch, font=f2, fill=(36, 36, 34)) if False else None
for i, ch in enumerate('紀泰山銘摩崖石刻'):
    dr.text((W - 100, 432 + i * 44), ch, font=f2, fill=(36, 36, 34))
for i, ch in enumerate('中華人民共和國國務院'):
    dr.text((60, 500 + i * 30), ch, font=f3, fill=(50, 50, 46))
dr.text((60, 700), '二〇〇一年六月', font=f3, fill=(50, 50, 46))
im.save(os.path.join(OUT, 'stele_guobao.png'))
print('stele_guobao ok')
