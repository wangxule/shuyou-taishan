from PIL import Image
import os
d = r'D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\textures'
for n in ['leaf_cypress.png','leaf_huai.png','leaf_pine.png']:
    im = Image.open(os.path.join(d, n))
    bg = Image.new('RGBA', im.size, (215, 220, 228, 255))
    bg.alpha_composite(im)
    bg.convert('RGB').save(os.path.join(d, '_prev_' + n.replace('.png', '.jpg')))
print('ok')