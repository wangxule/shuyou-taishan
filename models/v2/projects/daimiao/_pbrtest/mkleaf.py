from PIL import Image
im=Image.new('RGBA',(16,16),(30,80,30,0))
for y in range(4,12):
    for x in range(4,12): im.putpixel((x,y),(50,120,50,255))
im.save(r'D:\project\opensource\shuyou-taishan\models\v2\projects\daimiao\_pbrtest\leaf.png')
print('ok')