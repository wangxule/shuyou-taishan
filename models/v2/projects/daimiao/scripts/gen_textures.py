
# -*- coding: utf-8 -*-
"""Generate procedural texture atlas for the Daimiao M1 pilot (PIL only).
All artwork is original procedural/synthetic (no copyrighted photos embedded).
Run:  python gen_textures.py
"""
import os, math, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'textures')
os.makedirs(OUT, exist_ok=True)
FONT_KAI = r'C:\Windows\Fonts\STKAITI.TTF'
FONT_XING = r'C:\Windows\Fonts\STXINGKA.TTF'
FONT_SONG = r'C:\Windows\Fonts\STSONG.TTF'
FONT_FANG = r'C:\Windows\Fonts\STFANGSO.TTF'

def save(im, name, q=88):
    p = os.path.join(OUT, name)
    if name.lower().endswith('.jpg'):
        im.convert('RGB').save(p, quality=q, subsampling=1)
    else:
        im.save(p)
    print('wrote', name, im.size)

def noise_overlay(im, amount=10, seed=1):
    rnd = random.Random(seed)
    px = im.load(); w,h = im.size
    for y in range(h):
        for x in range(w):
            r,g,b = px[x,y][:3]
            n = rnd.randint(-amount, amount)
            px[x,y] = (max(0,min(255,r+n)), max(0,min(255,g+n)), max(0,min(255,b+n)))
    return im

# ---------------- roof tiles ----------------
def roof_tile(name, base, light, dark, seed=2):
    W=H=512
    im = Image.new('RGB',(W,H),base)
    px = im.load()
    rnd = random.Random(seed)
    # 8 tube ridges across u, 12 tile courses down v
    tube = W//8; course = H//12
    for x in range(W):
        t = (x % tube)/tube
        # cylinder shading: bright centre, dark both edges
        h = 0.5 + 0.5*math.cos((t-0.5)*2*math.pi)
        for y in range(H):
            c = (math.sin((y%course)/course*math.pi)**0.5)
            v = 0.82 + 0.25*h
            # tile course shadow near the lower edge (overlap)
            if y%course > course-5: v *= 0.62
            if x%tube < 3: v *= 0.55
            if x%tube == 3: v *= 0.8
            col = tuple(max(0,min(255,int(base[i]*v + (light[i]-base[i])*h*0.35))) for i in range(3))
            px[x,y]=col
    # add mottling
    noise_overlay(im, 8, seed)
    im = im.filter(ImageFilter.GaussianBlur(0.4))
    save(im, name, 90)

roof_tile('roof_yellow.png', (176,120,36), (235,186,80), (90,60,20), 3)
roof_tile('roof_grey.png', (92,96,100), (150,155,160), (40,42,46), 4)

# ---------------- brick wall ----------------
def brick():
    W=H=512
    im=Image.new('RGB',(W,H),(122,120,112)); dr=ImageDraw.Draw(im)
    rnd=random.Random(11)
    bh=32; bw=96
    for r in range(H//bh+1):
        off = (bw//2) if r%2 else 0
        for c in range(-1, W//bw+2):
            x0=c*bw+off; y0=r*bh
            g = rnd.randint(-16,16)
            col=(124+g,122+g,114+g)
            dr.rectangle([x0+2,y0+2,x0+bw-3,y0+bh-3], fill=col)
            # slight top highlight
            dr.line([x0+3,y0+3,x0+bw-4,y0+3], fill=(min(255,150+g),min(255,148+g),min(255,140+g)))
    noise_overlay(im,6,12)
    im.filter(ImageFilter.GaussianBlur(0.5)).save(os.path.join(OUT,'brick_grey.png'))
    save(im,'brick_grey.png')
brick()

# ---------------- red plaster wall ----------------
def red_wall():
    W=H=512
    im=Image.new('RGB',(W,H),(150,54,42)); px=im.load(); rnd=random.Random(7)
    for y in range(H):
        for x in range(W):
            n = rnd.randint(-10,10) + int(8*math.sin(x*0.07)*math.sin(y*0.05))
            px[x,y]=(max(0,min(255,150+n)),max(0,min(255,54+n//2)),max(0,min(255,42+n//2)))
    im=im.filter(ImageFilter.GaussianBlur(0.8))
    save(im,'wall_red.png',90)
red_wall()

# ---------------- stone paving ----------------
def paving(name, base=(158,154,143), size=512, slabs=4, seed=5):
    W=H=size
    im=Image.new('RGB',(W,H),base); dr=ImageDraw.Draw(im); rnd=random.Random(seed)
    s=W//slabs
    for r in range(slabs):
        for c in range(slabs):
            off = (s//2) if r%2 else 0
            g=rnd.randint(-15,15)
            dr.rectangle([c*s+off+1, r*s+1, c*s+off+s-2, r*s+s-2], fill=(base[0]+g,base[1]+g,base[2]+g))
    dr.line([(0,0),(W,0)], fill=(105,101,92), width=2)
    noise_overlay(im,7,seed)
    im=im.filter(ImageFilter.GaussianBlur(0.6))
    save(im,name,88)

paving('stone_paving.png',(156,151,137),512,4,5)
paving('stone_floor.png',(120,116,108),512,6,6)
paving('brick_ground.png',(126,120,108),512,8,9)

# ---------------- caihua (painted beam) ----------------
def caihua():
    W,H=512,128
    im=Image.new('RGB',(W,H),(22,72,86)); dr=ImageDraw.Draw(im)
    # blue/green alternating bands with gold lines & swirls
    for i in range(4):
        col=(22,82,96) if i%2==0 else (26,90,66)
        dr.rectangle([i*128,0,i*128+127,H], fill=col)
        # gold frame
        dr.rectangle([i*128+3,4,i*128+124,H-5], outline=(198,158,72), width=3)
        # cloud scrolls
        cx=i*128+64; cy=H//2
        for k in range(3):
            r=14+k*13
            dr.arc([cx-r,cy-r,cx+r,cy+r], 0, 300, fill=(214,175,86), width=3)
        dr.ellipse([cx-9,cy-9,cx+9,cy+9], fill=(178,48,38), outline=(222,186,96), width=2)
    # small gold dots
    for x in range(8,W,16):
        dr.ellipse([x-2,8,x+2,12], fill=(230,196,108))
    im=im.filter(ImageFilter.GaussianBlur(0.3))
    save(im,'caihua.png')
caihua()

# ---------------- lattice window / door ----------------
def lattice():
    S=512
    im=Image.new('RGB',(S,S),(38,26,20)); dr=ImageDraw.Draw(im)
    # gold-brown diamond lattice (三交六椀 style simplified)
    colw=(150,50,38); gold=(206,170,96)
    for i in range(-S, S*2, 64):
        dr.line([(i,0),(i+S,S)], fill=gold, width=8)
        dr.line([(i,0),(i-S,S)], fill=gold, width=8)
    for i in range(0,S,128):
        dr.line([(i,0),(i,S)], fill=colw, width=12)
    for j in range(0,S,128):
        dr.line([(0,j),(S,j)], fill=colw, width=12)
    dr.rectangle([0,0,S-1,S-1], outline=colw, width=14)
    save(im,'lattice.png')
lattice()

def door_red():
    W,H=256,512
    im=Image.new('RGB',(W,H),(132,30,25)); dr=ImageDraw.Draw(im)
    for y in range(40, H-40, 56):
        for x in range(34, W-30, 56):
            dr.ellipse([x-11,y-11,x+11,y+11], fill=(205,164,78), outline=(92,60,28), width=3)
            dr.ellipse([x-5,y-5,x+5,y+5], fill=(244,214,130))
    dr.rectangle([0,0,W-1,H-1], outline=(70,24,18), width=16)
    dr.line([(W//2,0),(W//2,H)], fill=(70,24,18), width=10)
    save(im,'door_red.png')
door_red()

# ---------------- ceiling with gold dragon pattern ----------------
def ceiling():
    S=512
    im=Image.new('RGB',(S,S),(22,50,44)); dr=ImageDraw.Draw(im)
    for gy in range(2):
        for gx in range(2):
            cx=gx*256+128; cy=gy*256+128
            dr.ellipse([cx-100,cy-100,cx+100,cy+100], outline=(205,170,84), width=5)
            dr.ellipse([cx-78,cy-78,cx+78,cy+78], outline=(160,120,50), width=2)
            # coiled dragon: spiral polygons
            for k in range(30):
                a=k*0.55; r=8+k*2.4
                x=cx+math.cos(a)*r*1.4; y=cy+math.sin(a)*r
                dr.ellipse([x-5,y-5,x+5,y+5], fill=(198,160,70))
            dr.ellipse([cx-20,cy-20,cx+20,cy+20], fill=(176,44,36), outline=(226,190,100), width=3)
    save(im,'ceiling.png')
ceiling()

# ---------------- plaque helper ----------------
def plaque(name, text, vertical=True, size=None, bg=(22,36,58), fg=(226,190,100), font=FONT_KAI, border=True):
    if size is None: size = (256,512) if vertical else (512,256)
    W,H=size
    im=Image.new('RGB',(W,H),bg); dr=ImageDraw.Draw(im)
    # subtle gradient
    for i in range(H):
        c=(bg[0]+int(14*i/H), bg[1]+int(12*i/H), bg[2]+int(10*i/H))
        dr.line([(0,i),(W,i)], fill=c)
    if border:
        for k,(w,col) in enumerate([(10,(168,126,52)),(4,(232,196,110))]):
            dr.rectangle([6+k*7,6+k*7,W-7-k*7,H-7-k*7], outline=col, width=w)
    n=len(text)
    if vertical:
        fs=min(int((H-60)/n*0.92), int(W*0.72))
        f=ImageFont.truetype(font, fs)
        for i,ch in enumerate(text):
            bb=dr.textbbox((0,0),ch,font=f)
            tw=bb[2]-bb[0]; th=bb[3]-bb[1]
            dr.text(((W-tw)/2-bb[0], 30+i*(H-60)/n + ((H-60)/n-th)/2-bb[1]), ch, font=f, fill=fg)
    else:
        fs=min(int(W*0.8/n), int(H*0.68))
        f=ImageFont.truetype(font, fs)
        for i,ch in enumerate(text):
            bb=dr.textbbox((0,0),ch,font=f)
            tw=bb[2]-bb[0]; th=bb[3]-bb[1]
            dr.text((W*(i+0.5)/n-tw/2-bb[0], (H-th)/2-bb[1]), ch, font=f, fill=fg)
    # slight shadow via blur composite
    im=im.filter(ImageFilter.GaussianBlur(0.4))
    save(im,name)

plaques = [
 ('plaque_tiankuang.png','宋天贶殿',True),
 ('plaque_peitian.png','配天门',False),
 ('plaque_renan.png','仁安门',False),
 ('plaque_zhengyang.png','正阳门',False),
 ('plaque_houzai.png','厚载门',False),
 ('plaque_houqin.png','后寝宫',False),
 ('plaque_yaocan.png','遥参亭',False),
 ('plaque_hanbai.png','汉柏院',False),
 ('plaque_dongyuzuo.png','东御座',False),
 ('plaque_bingling.png','炳灵门',False),
 ('plaque_peitianzuozhen.png','配天作镇',False),
 ('plaque_dadeyuesheng.png','大德曰生',False),
 ('plaque_daimiaofang.png','岱庙坊',True),
 ('plaque_daimiao.png','岱庙',True),
]
for nm,t,v in plaques:
    plaque(nm,t,v)

# couplets (vertical, long)
def couplet(name, text):
    W,H=128,1024
    im=Image.new('RGB',(W,H),(30,26,22)); dr=ImageDraw.Draw(im)
    dr.rectangle([3,3,W-4,H-4], outline=(132,104,66), width=4)
    n=len(text); fs=int((H-20)/n*0.82); f=ImageFont.truetype(FONT_KAI, fs)
    for i,ch in enumerate(text):
        bb=dr.textbbox((0,0),ch,font=f)
        dr.text(((W-(bb[2]-bb[0]))/2-bb[0], 12+i*(H-20)/n), ch, font=f, fill=(220,192,120))
    save(im,name)
couplet('couplet_south_a.png','峻极于天赞化体元生万物')
couplet('couplet_south_b.png','帝出乎震赫声濯灵镇东方')
couplet('couplet_north_a.png','为众岳之统宗万国是瞻巍巍乎德何可尚')
couplet('couplet_north_b.png','掺群灵之总摄九州待命荡荡乎功孰与京')

# ---------------- stele inscriptions ----------------
def stele_tex(name, title, body_cols, seed=1):
    W,H=384,768
    im=Image.new('RGB',(W,H),(58,60,58)); dr=ImageDraw.Draw(im); rnd=random.Random(seed)
    # mottled stone
    px=im.load()
    for y in range(H):
        for x in range(W):
            n=rnd.randint(-14,14)
            px[x,y]=(58+n,60+n,58+n)
    # border
    dr.rectangle([12,12,W-13,H-13], outline=(150,150,140), width=3)
    # title column on right
    f_title=ImageFont.truetype(FONT_KAI, 40)
    for i,ch in enumerate(title):
        dr.text((W-64, 30+i*44), ch, font=f_title, fill=(205,200,180))
    # body columns right-to-left
    f_body=ImageFont.truetype(FONT_SONG, 24)
    for ci,col in enumerate(body_cols):
        x=W-116-ci*44
        if x<16: break
        for ri,ch in enumerate(col[:26]):
            dr.text((x, 28+ri*27), ch, font=f_body, fill=(176,172,152))
    im=im.filter(ImageFilter.GaussianBlur(0.35))
    save(im,name,86)

stele_tex('stele_xuanhe.png','宣和重修泰岳庙碑',[
 '诏命屡降增治宫宇缭垣外周岿然如清都紫极望之者知其为神灵所宅凡为殿寝堂阁门亭库馆楼观廊庑合八百一十三楹',
 '岱宗之祀历代不废宋大中祥符二年大举增修'])
stele_tex('stele_fengsi.png','封祀坛颂碑',[
 '东岳泰山之神主宰东方生生不息万物资始自古帝王封禅告成必于是焉',
 '宋大中祥符元年车驾东巡登封泰山'])

# ---------------- mural: 泰山神启跸回銮图 (original procedural interpretation) ----------------
def mural():
    W,H=4096,256
    rnd=random.Random(42)
    im=Image.new('RGB',(W,H),(182,156,108)); dr=ImageDraw.Draw(im)
    # aged silk wash
    for i in range(0,W,8):
        shade=rnd.randint(-8,8)
        dr.rectangle([i,0,i+8,H], fill=(182+shade,156+shade,108+shade))
    # mountains (three distant ranges)
    for layer,(yy,amp,col) in enumerate([(150,40,(96,112,102)),(170,30,(118,126,110)),(190,20,(140,132,106))]):
        pts=[(0,H)]
        x=0
        while x<W:
            x+=rnd.randint(24,70); y=yy - rnd.randint(0,amp)
            pts.append((x,y))
        pts += [(W,H)]
        dr.polygon(pts, fill=col)
    # mist bands
    for k in range(30):
        x=rnd.randint(0,W); y=rnd.randint(120,230); w=rnd.randint(120,420); h=rnd.randint(10,26)
        dr.ellipse([x,y,x+w,y+h], fill=(206,190,150))
    # processional figures in two registers
    def horse(x, y, s, col):
        # stylised horse silhouette
        body=[(0,0),(14,-10),(40,-12),(46,-22),(48,-42),(58,-42),(62,-22),(78,-16),(86,-4),(84,8),(74,4),(70,22),(68,44),(60,44),(58,20),(34,20),(30,24),(26,44),(18,44),(16,20),(6,14)]
        dr.polygon([(x+px*s, y+py*s) for px,py in body], fill=col)
        dr.line([(x+50*s,y-40*s),(x+58*s,y-60*s),(x+72*s,y-62*s)], fill=col, width=max(2,int(4*s)))
        dr.ellipse([x+40*s,y-52*s,x+56*s,y-36*s], fill=col)
    def figure(x,y,s,col):
        dr.ellipse([x-7*s,y-50*s,x+7*s,y-36*s], fill=col)
        dr.polygon([(x-10*s,y-36*s),(x+10*s,y-36*s),(x+14*s,y-4*s),(x-14*s,y-4*s)], fill=col)
        dr.rectangle([x-4*s,y-4*s,x-1*s,y+18*s], fill=col); dr.rectangle([x+1*s,y-4*s,x+4*s,y+18*s], fill=col)
    def banner(x,y,s,col):
        dr.line([(x,y),(x,y-70*s)], fill=col, width=max(2,int(3*s)))
        dr.polygon([(x,y-70*s),(x+26*s,y-60*s),(x+4*s,y-48*s)], fill=col)

    palette=[(108,34,26),(120,44,28),(44,54,62),(84,62,36),(98,78,44)]
    # left group: 启跸 (departure) 0..1900
    x=120
    for i in range(38):
        y=150 + rnd.randint(-10,24) + (i%3)*18
        s=rnd.choice([0.75,0.9,1.0,1.1])
        c=rnd.choice(palette)
        if i%4==0: banner(x,y,s,c)
        if i%3!=0: horse(x,y,s,c)
        if i%3==0: figure(x,y,s,c)
        x += rnd.randint(42,76)
    # central chariot (泰山神) around x=2000
    cx=2020
    dr.rectangle([cx-95,100,cx+95,190], fill=(104,32,24))
    dr.rectangle([cx-100,100,cx+100,112], fill=(196,160,80))
    dr.ellipse([cx-66,74,cx+66,116], fill=(130,48,30), outline=(206,170,86), width=4)
    figure(cx,150,1.6,(134,48,30))
    dr.ellipse([cx-16,96,cx+16,118], fill=(214,176,98))
    for wx in (cx-110,cx+92):
        dr.ellipse([wx-22,150,wx+22,194], outline=(60,40,28), width=8)
    for k in range(4):
        banner(cx-150+k*90, 118, 1.5, (110,40,28))
    # right group: 回銮 2200..4000
    x=2220
    for i in range(30):
        y=146 + rnd.randint(-8,24) + (i%3)*16
        s=rnd.choice([0.7,0.85,1.0])
        c=rnd.choice(palette)
        if i%3==0: banner(x,y,s,c)
        if i%4!=0: horse(x,y,s,c)
        else: figure(x,y,s,c)
        x += rnd.randint(40,70)
    # fine ink outlines & weathering: random flecks, top/bottom borders
    for k in range(1600):
        x=rnd.randint(0,W-1); y=rnd.randint(0,H-1)
        px=im.getpixel((x,y)); f=rnd.choice([-20,-12,10,16])
        im.putpixel((x,y),tuple(max(0,min(255,c+f)) for c in px))
    dr.rectangle([0,0,W-1,H-1], outline=(88,66,40), width=4)
    im=im.filter(ImageFilter.GaussianBlur(0.6))
    save(im,'mural_taishan.jpg',86)
mural()

# ---------------- ground lattice for garden: not needed ----------------
print('textures done', len(os.listdir(OUT)))
