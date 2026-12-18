from PIL import Image
import glob, os
d=r'D:/project/opensource/shuyou-taishan/models/v2/projects/batch-mid-a/references/video-175-191'
fs=sorted(glob.glob(d+'/f*.jpg'))
print(len(fs), fs[:2])
if fs:
  w,h=Image.open(fs[0]).size
  sheet=Image.new('RGB',(w*4,h*4),(20,20,20))
  from PIL import ImageDraw
  dr=ImageDraw.Draw(sheet)
  for i,f in enumerate(fs[:16]):
    im=Image.open(f); sheet.paste(im,((i%4)*w,(i//4)*h)); dr.text(((i%4)*w+5,(i//4)*h+5),str(175+i),fill=(255,255,0))
  sheet.save(d+'/sheet.jpg',quality=85)