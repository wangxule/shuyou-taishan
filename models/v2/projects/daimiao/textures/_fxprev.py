from PIL import Image
import os
d=r'D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\textures'
for n in ['fx_halo.png','fx_aura.png','fx_smoke.png']:
    im=Image.open(os.path.join(d,n))
    bg=Image.new('RGBA',im.size,(18,20,26,255)); bg.alpha_composite(im)
    bg.convert('RGB').save(os.path.join(d,'_prevdark_'+n.replace('.png','.jpg')))
print('ok')