from PIL import Image
import os
T=os.path.join(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b','textures')
im=Image.open(os.path.join(T,'inscr_jingshiyu_base.jpg'))
print(im.size)
im.resize((900,1012)).save(os.path.join(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b','_scratch','inscr_small.jpg'), quality=88)
im.crop((700,2400,1900,3300)).save(os.path.join(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b','_scratch','inscr_crop.jpg'), quality=90)
names=['plaque_doumugong.png','plaque_hutian.png','plaque_sanqing.png','couplet_hutian_r.png','couplet_hutian_l.png','plaque_gs_source.png','couplet_gs_r.png','decal_baojingshi.png','stele_doumugong.png','plaque_doumudian.png']
sheet=Image.new('RGB',(1400,900),(40,40,40)); x=0;y=0; rowh=0
for n in names:
    i=Image.open(os.path.join(T,n)).convert('RGBA')
    i.thumbnail((300,400))
    bg=Image.new('RGB',i.size,(120,120,120)); bg.paste(i,(0,0),i)
    if x+i.width>1400: x=0; y+=rowh+8; rowh=0
    sheet.paste(bg,(x,y)); x+=i.width+8; rowh=max(rowh,i.height)
sheet.save(os.path.join(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b','_scratch','plaque_sheet.jpg'), quality=90)