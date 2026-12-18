from PIL import Image
im = Image.open(r"D:\project\opensource\shuyou-taishan\models\v2\projects\shibapan\renders\cameras\tight18.png")
w,h = im.size
im.crop((520, 120, 1000, 460)).resize((960, 680)).save(r"D:\project\opensource\shuyou-taishan\models\v2\projects\shibapan\renders\looktest\tight18_crop.png")