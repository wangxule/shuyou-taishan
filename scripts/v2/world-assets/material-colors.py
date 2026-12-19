# Material base-colour mean sampler for M8 LOD1 vertex colours.
# Usage: python material-colors.py <root> <out.json>
# For each source GLB, read every material's baseColorTexture (embedded) with PIL,
# average in linear light (alpha-weighted), multiply baseColorFactor, write per-material RGB.
import json, sys, io, struct, os
from PIL import Image
import numpy as np

def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def load_glb(path):
    b = open(path, 'rb').read()
    jl = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20 + jl])
    bin_start = 20 + jl + 8
    return j, b, bin_start

def image_bytes(j, b, bin_start, img_idx):
    im = j['images'][img_idx]
    if 'bufferView' not in im:
        return None
    bv = j['bufferViews'][im['bufferView']]
    off = bin_start + bv.get('byteOffset', 0)
    return b[off: off + bv['byteLength']]

def mean_colour(j, b, bin_start, mat):
    pbr = mat.get('pbrMetallicRoughness', {})
    factor = pbr.get('baseColorFactor', [1, 1, 1, 1])
    rgb = np.array(factor[:3], dtype=np.float32)
    tex = pbr.get('baseColorTexture')
    if tex is not None:
        try:
            t = j['textures'][tex['index']]
            src = t.get('source')
            if src is not None:
                raw = image_bytes(j, b, bin_start, src)
                if raw is not None:
                    img = Image.open(io.BytesIO(raw)).convert('RGBA')
                    w, h = img.size
                    if w * h > 96 * 96:
                        img = img.resize((64, 64))
                    a = np.asarray(img).astype(np.float32) / 255.0
                    alpha = a[..., 3:4]
                    wsum = float(alpha.sum())
                    if wsum > 1e-3:
                        mean_srgb = (a[..., :3] * alpha).sum(axis=(0, 1)) / wsum
                    else:
                        mean_srgb = a[..., :3].mean(axis=(0, 1))
                    rgb = rgb * srgb_to_linear(mean_srgb)
        except Exception as e:
            sys.stderr.write('warn mean fail %s: %s\n' % (mat.get('name'), e))
    return [float(x) for x in np.clip(rgb, 0, 1)]

def main():
    root = sys.argv[1]
    out = sys.argv[2]
    ids = ['daimiao','hongmengong','shibapan','tianjie','kuaihuosanli','bixiaci','daizongfang','guandimiao','yitianmen','wanxianlou','doumugong','jingshiyu','hutian','huimaling','zhongtianmen','yunbuqiao','wudafusong','wangrensong','chaoyangdong','duisongshan','shengxianfang','nantianmen','tangmoya','wuyueduzun','yuhuangding','riguanfeng']
    result = {}
    for sid in ids:
        sub = 'public/v2/models/pilots' if sid in ('daimiao','hongmengong','shibapan') else 'public/v2/models/landmarks'
        p = os.path.join(root, sub, sid + '.glb')
        j, b, bs = load_glb(p)
        result[sid] = [mean_colour(j, b, bs, m) for m in j.get('materials', [])]
        print(sid, len(result[sid]), 'materials')
    json.dump(result, open(out, 'w'))
    print('wrote', out)

main()
