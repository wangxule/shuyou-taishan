from PIL import Image
im=Image.open(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b\jingshiyu\renders\sutra.jpg')
im.crop((300,300,800,650)).resize((1000,700)).save(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b\_scratch\sutra_crop.jpg', quality=92)