from PIL import Image, ImageDraw, ImageFont
import os
fonts = ['SIMLI.TTF','STLITI.TTF','STKAITI.TTF','STXINGKA.TTF','simkai.ttf','STSONG.TTF','simfang.ttf','NotoSerifSC-VF.ttf','Source Han Serif SC Heavy (TrueType).ttf']
test = '壺天閣斗母宮三清殿登此山一半已是壺天造極頂千重尚多福地源頭活水天門傾瀉一簾雨梵石靈呵千載文暴經石試劍石高山流水'
for f in fonts:
    p = os.path.join('C:/Windows/Fonts', f)
    if not os.path.exists(p): print('missing', f); continue
    ft = ImageFont.truetype(p, 80)
    miss = [c for c in test if ft.getmask(c).getbbox() is None]
    print(f, 'missing:', ''.join(miss))