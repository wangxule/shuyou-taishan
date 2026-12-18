from PIL import Image, ImageDraw, ImageFont
import json, os
PROJ = r'D:/project/opensource/shuyou-taishan/models/projects/hongmen-route'
lay = json.load(open(r'D:/project/opensource/shuyou-taishan/public/models/route-layout.json', encoding='utf-8'))
W, H = 480, 270; cols = 4; rows = 7
sheet = Image.new('RGB', (cols*W, rows*(H+28)), (10,20,22)); d = ImageDraw.Draw(sheet)
font = ImageFont.truetype(r'C:/Windows/Fonts/simsun.ttc', 20)
for i, st in enumerate(lay['stops']):
    im = Image.open(os.path.join(PROJ, 'renders', 'cam-check', st['id'] + '.png')).convert('RGB').resize((W, H))
    x = (i % cols) * W; y = (i // cols) * (H + 28)
    sheet.paste(im, (x, y))
    d.text((x + 6, y + H + 2), '%02d %s' % (st['order'], st['name']), font=font, fill=(240, 220, 170))
sheet.save(os.path.join(PROJ, 'renders', 'cam-check', 'contact-sheet.jpg'), quality=88)
print('contact sheet saved', sheet.size)