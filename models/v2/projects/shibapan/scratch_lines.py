lines = open("build.py", encoding="utf-8").read().splitlines()
keys = ["MATDEF = {", "MATS = {}", "UV_TILE = {", "TEXDIR =", "def new_coll", "def _ang", "# ====", "TEX_INFO = {}", "def _make_mist_mat", "MATS[\"mist\"] =", "for _nm, _pf in"]
for i, l in enumerate(lines, 1):
    if any(k in l for k in keys):
        print(i, l[:110])