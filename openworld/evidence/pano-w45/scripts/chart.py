from PIL import Image, ImageDraw, ImageFont
import json, math
lat = json.load(open(r'.tmp/pano-w45/proto/wide-ramp/lateral-analysis.json'))['summary']
L = [-8,-7.5,-7,-6.5,-5.5,-4.5,-3.2,-2.5,-2.3,0,2.3,2.5,3.2,4.5,5.5,6.5,7,7.5,8]
W,H=1520,680
im=Image.new('RGB',(W,H),(13,18,24)); d=ImageDraw.Draw(im)
def F(sz,b=False):
    try: return ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf' if b else 'C:/Windows/Fonts/arial.ttf', sz)
    except: return ImageFont.load_default()
fg=(236,238,242); dim=(150,158,170); grid=(48,56,66); red=(255,120,100); green=(90,220,150); blue=(110,170,255)
d.text((40,22),'W45 · lateral top-ground offset vs route y — before / after 13-column wide ramp', font=F(25,True), fill=fg)
d.text((40,58),'202,692 samples · 65 full chunks · GroundSampler top ground − route row y · negative = below route (drop)', font=F(15), fill=dim)
# ---- left: mean offset by lateral
x0,y0,x1,y1=70,130,760,560
d.rectangle([x0,y0,x1,y1], outline=grid)
ymin=-2.0; ymax=0.4
def px(latv): return x0+(latv+8)/16*(x1-x0)
def py(v): return y1-(v-ymin)/(ymax-ymin)*(y1-y0)
for v in [-2.0,-1.5,-1.0,-0.5,0.0]:
    yy=py(v); d.line([x0,yy,x1,yy], fill=grid); d.text((x0-44,yy-8),f'{v:.1f}',font=F(12),fill=dim)
for latv in [-8,-6.5,-2.3,0,2.3,6.5,8]:
    xx=px(latv); d.line([xx,y0,xx,y1], fill=(36,48,58) if abs(latv) in (2.3,6.5) else grid)
    d.text((xx-12,y1+6),str(latv),font=F(12),fill=dim)
for latv in [-2.3,2.3,6.5,-6.5]:
    d.text((px(latv)+4,y0+4),'±2.3' if abs(latv)==2.3 else '±6.5', font=F(11), fill=dim)
def line(vals,color):
    pts=[(px(l),py(v)) for l,v in zip(L,vals)]
    d.line(pts,fill=color,width=3)
    for p in pts: d.ellipse([p[0]-3,p[1]-3,p[0]+3,p[1]+3],fill=color)
before=[lat[str(l)]['meanB'] for l in L]; after=[lat[str(l)]['meanA'] for l in L]
line(before, red); line(after, green)
d.text((x0+16,y0+16),'— BEFORE (W31 union, 3-col ramp ±2.3m)',font=F(15,True),fill=red)
d.text((x0+16,y0+42),'— AFTER (wide ramp 13-col ±6.5m)',font=F(15,True),fill=green)
d.text((x0+16,y0+76),'at ±2.5m: before −1.76m → after −0.003m',font=F(14),fill=fg)
d.text((x0+16,y0+98),'voids: 483→0 at +2.5m ; 513→0 at −2.5m',font=F(14),fill=fg)
d.text((x1-230,y0+16),'mean offset (m)',font=F(12),fill=dim)
# ---- right: share of samples < -1.0m
bx0,by0,bx1,by1=850,130,1480,560
d.rectangle([bx0,by0,bx1,by1], outline=grid)
def bx(i): return bx0+20+i*(bx1-bx0-40)/len(L)
def by(v): return by1-v/100*(by1-by0)
for v in [0,25,50,75,100]:
    yy=by(v); d.line([bx0,yy,bx1,yy], fill=grid); d.text((bx0-36,yy-8),f'{v}%',font=F(12),fill=dim)
bw=(bx1-bx0-40)/len(L)*0.36
for i,l in enumerate(L):
    s=lat[str(l)]; n=s['n']
    b=s['lt10B']/n*100; a=s['lt10A']/n*100
    d.rectangle([bx(i)-bw-1,by(b),bx(i)-1,by1], fill=red)
    d.rectangle([bx(i)+1,by(a),bx(i)+1+bw,by1], fill=green)
    if i%2==0: d.text((bx(i)-10,by1+6),str(l),font=F(11),fill=dim)
d.text((bx0+10,by0-30),'share of samples with top-ground < −1.0 m  (red=before · green=after)',font=F(15,True),fill=fg)
d.text((bx0+10,by1+30),'after: 0% for |lat| 2.5–6.5 m; residual at |lat|≥7 m is terrain (median −1.15m, p05 −3.7m)',font=F(13),fill=dim)
d.text((40,H-30),'Transition: at 6.5m edge after=−0.807m → at 6.75m median −1.15m = 0.34m step > player maxStepHeight 0.26 (playerController.ts:258) → W44 added a 65-chunk road-shoulder band (p99 step 0.19m).',font=F(13),fill=(250,220,150))
im.save(r'evidence/pano-w45/shots/lateral-before-after.png')
print('saved')