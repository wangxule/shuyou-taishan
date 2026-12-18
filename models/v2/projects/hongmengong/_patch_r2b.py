import io
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\build.py"
s = io.open(f, encoding="utf-8").read()
marker = 'if __name__ == "__main__":'
assert marker in s
idx = s.rindex(marker)
s = s[:idx] + open(r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\_tree_code.txt", encoding="utf-8").read() + "\n\n" + s[idx:]
s = s.replace("    build_details()\n    build_yuanjun_interior()", "    build_details()\n    realize_leaf_meshes()\n    build_yuanjun_interior()")
io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("tree code inserted")
