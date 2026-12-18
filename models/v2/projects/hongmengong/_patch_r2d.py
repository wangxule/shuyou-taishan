import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\build.py"
s = io.open(f, encoding="utf-8").read()
# rename old interior builder so the new definition (inserted before __main__) is used
s = s.replace("def build_yuanjun_interior():", "def build_yuanjun_interior_legacy():", 1)
marker = 'if __name__ == "__main__":'
idx = s.rindex(marker)
s = s[:idx] + open(r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\_interior_v2.txt", encoding="utf-8").read() + "\n\n" + s[idx:]
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("interior v2 inserted")
