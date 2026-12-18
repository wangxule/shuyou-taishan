import json, math, random
from PIL import Image, ImageDraw, ImageFont
ROOT = r'D:/project/opensource/shuyou-taishan'
raw = json.load(open(ROOT+'/models/projects/hongmen-route/scripts/analysis_raw.json', encoding='utf-8'))
n=len(raw)
S=0.86
P=[[p['xr']*S, p['zr']*S] for p in raw]
anchor=[list(v) for v in P]
# custom: give some stops more 'room' - anchor weights
w=[1.0]*n
DMIN=2.35
# extra target separation hints for certain pairs
def relax(iters=5000):
    global P
    for it in range(iters):
        # spring to anchor
        for i in range(n):
            P[i][0] += (anchor[i][0]-P[i][0])*0.004*w[i]
            P[i][1] += (anchor[i][1]-P[i][1])*0.004*w[i]
        # pairwise repulsion
        for i in range(n):
            for j in range(i+1,n):
                dx=P[j][0]-P[i][0]; dz=P[j][1]-P[i][1]
                d=math.hypot(dx,dz)
                if d<1e-6: dx=0.01; dz=0.01; d=0.014
                if d<DMIN:
                    f=(DMIN-d)*0.5
                    ux=dx/d; uz=dz/d
                    P[i][0]-=ux*f; P[i][1]-=uz*f; P[j][0]+=ux*f; P[j][1]+=uz*f
relax()
# report
mn=1e9
for i in range(n):
    for j in range(i+1,n):
        d=math.hypot(P[j][0]-P[i][0], P[j][1]-P[i][1]); mn=min(mn,d)
print('min pair', round(mn,2))
for i,p in enumerate(raw):
    print('%2d %-14s x %6.2f z %6.2f  (anchor %6.2f %6.2f)' % (p['order'], p['id'], P[i][0], P[i][1], anchor[i][0], anchor[i][1]))
plen=sum(math.hypot(P[i+1][0]-P[i][0], P[i+1][1]-P[i][1]) for i in range(n-1))
print('path len', round(plen,2))
# draw map
img=Image.new('RGB',(1000,1200),(14,24,24)); d=ImageDraw.Draw(img)
def tx(x): return int(500 + x*22)
def ty(z): return int(100 + (z+20)*22)
for i in range(n-1): d.line([tx(P[i][0]),ty(P[i][1]),tx(P[i+1][0]),ty(P[i+1][1])], fill=(190,150,80), width=2)
for i in range(n):
    x,y=tx(P[i][0]),ty(P[i][1]); d.ellipse([x-7,y-7,x+7,y+7], fill=(200,60,40)); d.text((x+10,y-8), str(raw[i]['order']), fill=(255,255,255))
img.save(ROOT+'/models/projects/hongmen-route/scripts/layout_relax.png')
json.dump([{'id':raw[i]['id'],'order':raw[i]['order'],'name':raw[i]['name'],'x':round(P[i][0],3),'z':round(P[i][1],3),'alt':raw[i]['alt'],'dem':raw[i]['dem'],'lat':raw[i]['lat'],'lon':raw[i]['lon']} for i in range(n)], open(ROOT+'/models/projects/hongmen-route/scripts/layout_relax.json','w',encoding='utf-8'), ensure_ascii=False, indent=1)