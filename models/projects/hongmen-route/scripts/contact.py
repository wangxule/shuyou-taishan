from PIL import Image, ImageDraw, ImageFont
import os, glob
root = r'D:/project/opensource/shuyou-taishan/media/images'
names = ['daimiao-1','daimiao-2','hongmengong-1','doumugong-1','jingshiyu-1','zhongtianmen-1','nantianmen-1','bixiaci-1','tangmoya-1','yuhuangding-1','riguanfeng-1','wangrensong-1','wudafusong-1','shengxianfang-1','shibapan-1','guandimiao-1']
font = ImageFont.truetype(r'C:/Windows/Fonts/msyh.ttc', 22)
for part in range(2):
    chunk = names[part*8:(part+1)*8]
    sheet = Image.new('RGB', (1600, 1200), (15,25,25))
    d = ImageDraw.Draw(sheet)
    for i, n in enumerate(chunk):
        im = Image.open(os.path.join(root, n + '.jpg')).convert('RGB')
        im.thumbnail((390, 350))
        x = (i % 4) * 400 + 5; y = (i // 4) * 600 + 5
        sheet.paste(im, (x, y))
        d.text((x + 4, y + 355), n, font=font, fill=(255,240,200))
    sheet.save(r'D:/project/opensource/shuyou-taishan/models/projects/hongmen-route/refs/contact-%d.jpg' % part, quality=85)
print('done')