from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
root=Path(r'D:/project/opensource/shuyou-taishan/openworld/evidence/p1-avatar/shots')
out=root.parent/'avatar-action-camera-sheet.png'
items=[
 ('17-showcase-full-body.png','全身 · Full body','frontwide · hat + cloak + 行者'),
 ('18-showcase-half-body.png','半身 · Half body','bust preset (fov 0.50)'),
 ('19-showcase-face-closeup.png','脸部特写 · Face close-up','face preset (fov 0.42)'),
 ('13-kneel-enter.png','跪拜 · mocap 下跪 enter','KneelMocap t≈0.55s (UAL1 Fixing_Kneeling→Rocketbox)'),
 ('14-kneel-worship.png','跪拜 · mocap 俯首 + 合十','KneelMocap hold (t≈1.35s) + prayer-hands IK'),
 ('15-kneel-rise.png','跪拜 · mocap 起身 rise','KneelMocap rise → Idle (3.8s timeline)'),
 ('16-bow.png','作揖 · standing bow','no kneel · bow 1 · arms IK 1'),
 ('01-idle.png','Idle · 斗笠披风（正面）','旧站 Xingzhe look 完成版'),
 ('11b-cloak-turn-end.png','转身 · cloak swing（背面）','披风/斗笠随 Spine2 / Head 动'),
]
W,H,CAP,PAD,TOP=640,400,58,16,76
cols,rows=3,3
SW=cols*W+(cols+1)*PAD; SH=TOP+rows*(H+CAP)+(rows-1)*12+PAD
sheet=Image.new('RGB',(SW,SH),'#11181b'); d=ImageDraw.Draw(sheet)
def font(sz,b=False):
  try: return ImageFont.truetype(r'C:/Windows/Fonts/msyhbd.ttc' if b else r'C:/Windows/Fonts/msyh.ttc', sz)
  except Exception: return ImageFont.load_default()
d.text((PAD,12),'行者 · 斗笠 / 礼仪动作 / 写真镜头 — 2026-12-20 follow-up',font=font(30,True),fill='#f2d98b')
d.text((PAD,52),'mocap kneel (UAL1 Fixing_Kneeling→Rocketbox) · procedural bow (作揖) · straw hat · face/full camera presets (preview evidence)',font=font(14),fill='#9fb3ad')
for i,(f,t,s) in enumerate(items):
  r,c=divmod(i,cols); x=PAD+c*(W+PAD); y=TOP+r*(H+CAP+12)
  im=Image.open(root/f).convert('RGB').resize((W,H),Image.LANCZOS); sheet.paste(im,(x,y))
  d.rectangle([x,y+H,x+W,y+H+CAP],fill='#162226')
  d.text((x+12,y+H+5),t,font=font(18,True),fill='#eaf4ef')
  d.text((x+12,y+H+31),s,font=font(12),fill='#91a8a1')
sheet.save(out,optimize=True); print(out, sheet.size)
