#!/usr/bin/env python3
"""Validate M20 granite_face a/b/c (seam-free, no baked joints)."""
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / 'public' / 'v4' / 'textures' / 'granite_face'
sys.path.insert(0, str(HERE))
from pbr_common import seam_ratio

def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()

def main():
    m = json.loads((OUT / 'textures-manifest.json').read_text(encoding='utf-8'))
    errs=[]; max_seam=0; n=0
    assert [s['id'] for s in m['sets']] == ['granite_face_a','granite_face_b','granite_face_c'], 'ids'
    for s in m['sets']:
        assert s['repeatMeters']==[4.0,4.0] and s['tilingAxes']=='uv'
        for k in ('albedo','normal','roughness','orm'):
            meta=s['files'].get(k); assert meta, (s['id'],k)
            fp=ROOT/meta['path']; n+=1
            if not fp.exists(): errs.append('missing '+meta['path']); continue
            if fp.stat().st_size!=meta['bytes']: errs.append('bytes '+s['id']+k)
            if sha(fp)!=meta['sha256']: errs.append('sha '+s['id']+k)
            im=Image.open(fp); arr=np.asarray(im)
            if im.size!=(2048,2048): errs.append('dims '+s['id']+k)
            if k=='normal':
                nn=arr.astype(np.float32)/127.5-1.0; ln=np.sqrt((nn*nn).sum(-1))
                if abs(float(ln.mean())-1)>0.01 or float(ln.min())<0.97 or float(ln.max())>1.03: errs.append('normal unit '+s['id'])
                if float(nn[...,2].min())<=0: errs.append('normal nz '+s['id'])
            if k=='orm':
                rg=np.asarray(Image.open(ROOT/s['files']['roughness']['path']).convert('L'))
                if not np.array_equal(arr[...,1],rg) or int(arr[...,2].max())!=0 or int(arr[...,0].min())!=255: errs.append('orm '+s['id'])
            rec=seam_ratio(arr)
            for ax in ('u','v'):
                max_seam=max(max_seam,float(rec[ax]))
                if rec[ax]>1.5: errs.append(f"seam {s['id']}.{k}.{ax}={rec[ax]:.2f}")
                if k in s['seamRatio'] and abs(float(s['seamRatio'][k][ax])-float(rec[ax]))>0.02: errs.append('stale seam '+s['id']+k)
        alb=np.asarray(Image.open(ROOT/s['files']['albedo']['path']).convert('RGB'),dtype=np.float32).mean(-1)
        dark=float((alb<95).mean())
        if dark>0.005: errs.append(f"baked joints? {s['id']} dark frac {dark:.3f}")
        if s['stats']['darkJointPixelsFrac']>0.005: errs.append('dark stat '+s['id'])
    pv=m.get('preview',{})
    for k in ('grid','sourceCompare'):
        if not (ROOT/pv[k]).exists(): errs.append('preview '+k)
    print(f"sets: 3  files: {n}  max seam ratio: {max_seam:.3f}  (dark<95 checked <=0.5%)")
    for e in errs: print('FAIL',e)
    print('RESULT:', 'PASS' if not errs else f'FAIL ({len(errs)})')
    return 0 if not errs else 1
if __name__=='__main__': raise SystemExit(main())