from PIL import ImageFont
f = ImageFont.truetype(r"C:\Windows\Fonts\simkai.ttf", 48)
chars = "門天南闢九霄仰步三天勝跡階崇萬級俯臨千嶂奇觀摩空閣升仙坊天門雲梯絕頂雲峰天地交泰層崖空谷東皇天路崧高峻極神功利濟天門長嘯神貺崇朝唯天為大知止觀止飛龍岩翔鳳嶺如登天龍門清道光年間魏祥摹刻"
miss = [c for c in dict.fromkeys(chars) if f.getmask(c).getbbox() is None]
print("missing glyphs:", miss)