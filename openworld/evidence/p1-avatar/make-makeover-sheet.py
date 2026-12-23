from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
root=Path(r'D:/project/opensource/shuyou-taishan/openworld/evidence/p1-avatar')
tmp=Path(r'D:/project/opensource/shuyou-taishan/openworld/.tmp')
shots=root/'shots'; app=root/'app-shots'
items=[
 (str(tmp/'avatar-face-ref-crop.jpg'), '用户参考：孩子脸（脸替换来源）', 'reference photo crop（仅内部对证）'),
 (str(shots/'19-showcase-face-closeup.png'), '新脸 · 脸部特写（保留原发型）', 'face preset · fov .42 · child face texture'),
 (str(shots/'17-showcase-full-body.png'), '中国古典长袍（交领右衽 + 腰带 + 下摆）', '14×24 CPU-skinned robe · 336 verts / 624 tris'),
 (str(shots/'03-run.png'), '奔跑 · 长袍遮腿（不再露裤腿/后腰）', 'run state · robe follows spine/pelvis'),
 (str(shots/'11b-cloak-turn-end.png'), '转身 · 披风加长加宽（遮到脚踝）', 'cloak 1.32 m · top 0.82 / hem 1.50'),
 (str(shots/'14-kneel-worship.png'), '跪拜 · 双手合十当胸（不是抱头）', 'KneelMocap + prayer-hands IK at chest'),
 (str(app/'14-avatar-full-body.png'), 'App 内 · 观相全身（新装 + 新脸）', 'in-app H view · full (fov .6)'),
 (str(app/'13-third-kneel.png'), 'App 内 · B 键跪拜（mocap）', 'in-app worship · kneel'),
 (str(app/'16-avatar-face-closeup.png'), 'App 内 · 观相脸部特写', 'in-app H view · face (fov .42)'),
]
W,H,CAP,PAD,TOP=640,400,58,14,74
cols,rows=3,3
SW=cols*W+(cols+1)*PAD; SH=TOP+rows*(H+CAP)+(rows-1)*10+PAD
sheet=Image.new('RGB',(SW,SH),'#11181b'); d=ImageDraw.Draw(sheet)
def font(sz,b=False):
  try: return ImageFont.truetype(r'C:/Windows/Fonts/msyhbd.ttc' if b else r'C:/Windows/Fonts/msyh.ttc', sz)
  except Exception: return ImageFont.load_default()
d.text((PAD,10),'行者 · 换脸 / 中国古典长袍 / 披风贴背 / 合十跪拜 — 2026-12-20 W12',font=font(28,True),fill='#f2d98b')
d.text((PAD,46),'child face from user reference · classical cross-collar robe + CPU skinned skirt · longer/wider cloak · KneelMocap prayer hands',font=font(14),fill='#9fb3ad')
for i,(path,t1,t2) in enumerate(items):
  r,c=divmod(i,cols); x=PAD+c*(W+PAD); y=TOP+r*(H+CAP+10)
  try:
    im=Image.open(path).convert('RGB')
    im.thumbnail((W,H),Image.LANCZOS)
    tile=Image.new('RGB',(W,H),'#0d1316'); tile.paste(im,((W-im.width)//2,(H-im.height)//2))
    sheet.paste(tile,(x,y))
  except Exception as e:
    d.rectangle([x,y,x+W,y+H],outline='#a33'); d.text((x+20,y+20),'missing '+path,fill='#f88')
  d.text((x+6,y+H+6),t1,font=font(20,True),fill='#e9f1eb')
  d.text((x+6,y+H+32),t2,font=font(13),fill='#93a8a0')
out=root/'avatar-makeover-sheet.png'; sheet.save(out); print('wrote',out,sheet.size)
