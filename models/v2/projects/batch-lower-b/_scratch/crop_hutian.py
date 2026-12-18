from PIL import Image
im = Image.open(r'D:\project\opensource\shuyou-taishan\media\images\hutian-1.jpg')
print(im.size)
w,h=im.size
im.crop((0, int(h*0.5), int(w*0.3), h)).resize((900,900)).save(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b\_scratch\hutian_left.jpg',quality=90)
im.crop((int(w*0.72), int(h*0.5), w, h)).resize((900,900)).save(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b\_scratch\hutian_right.jpg',quality=90)
im2 = Image.open(r'D:\project\opensource\shuyou-taishan\media\images\hutian-2.jpg')
im2.crop((0, int(h*0.35), int(w*0.35), int(h*0.85))).resize((900,900)).save(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b\_scratch\hutian2_left.jpg',quality=90)