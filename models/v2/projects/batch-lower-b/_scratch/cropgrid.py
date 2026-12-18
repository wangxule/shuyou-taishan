from PIL import Image
im=Image.open(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b\hutian\renders\aerial.jpg')
im.crop((0,470,420,720)).resize((840,500)).save(r'D:\project\opensource\shuyou-taishan\models\v2\projects\batch-lower-b\_scratch\crop_grid.jpg', quality=92)