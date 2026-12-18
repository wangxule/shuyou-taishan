from PIL import Image
for n in ['leaf_cypress.png','leaf_huai.png','leaf_pine.png']:
    im=Image.open(r'D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\textures\'+n)
    bg=Image.new('RGBA',im.size,(210,215,220,255)); bg.alpha_composite(im); bg.convert('RGB').save(r'D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\textures\_prev_'+n.replace('.png','.jpg'))
print('ok')