from PIL import Image, ImageDraw
import os
src = r'D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\textures'
names = ['stone_grey','stone_light','stone_dark','brick_grey','tile_grey','tile_dark','tile_hi','wood_red','wood_dark','wood_light','red_plaster','paving_a','cobble','rock_grey','rock_red','grass','earth','bark','paint_blue','paint_green','bronze','stone_red','brick_blue','red_dark']
W=256; sheet=Image.new('RGB',(W*6, W*4),(30,30,30)); d=ImageDraw.Draw(sheet)
for i,n in enumerate(names):
    p=os.path.join(src,'surf_'+n+'.png')
    if not os.path.exists(p): print('missing',n); continue
    im=Image.open(p).convert('RGB').resize((W,W))
    sheet.paste(im, ((i%6)*W, (i//6)*W)); d.text(((i%6)*W+6,(i//6)*W+6), n, fill=(255,255,0))
sheet.save(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b\_scratch\tex_sheet.jpg', quality=88)