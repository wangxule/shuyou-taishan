# -*- coding: utf-8 -*-
"""Compute GLB stats (tris, bbox, textures) for a landmark glb without bpy."""
import json, sys, hashlib, os

def stats(path):
    b = open(path, 'rb').read()
    jl = int.from_bytes(b[12:16], 'little')
    j = json.loads(b[20:20 + jl].decode('utf-8'))
    tris = 0; verts = 0
    for m in j.get('meshes', []):
        for p in m.get('primitives', []):
            a = p.get('attributes', {})
            if 'POSITION' not in a:
                continue
            verts += j['accessors'][a['POSITION']]['count']
            if 'indices' in p:
                tris += j['accessors'][p['indices']]['count'] // 3
            else:
                tris += j['accessors'][a['POSITION']]['count'] // 3
    mats = j.get('materials', [])
    xs = []; ys = []; zs = []
    for m in j.get('meshes', []):
        for p in m.get('primitives', []):
            a = j['accessors'][p['attributes']['POSITION']]
            if 'min' in a:
                xs += [a['min'][0], a['max'][0]]; ys += [a['min'][1], a['max'][1]]; zs += [a['min'][2], a['max'][2]]
    st = {
        'bytes': len(b), 'triangles': tris, 'vertices': verts,
        'objects': len([n for n in j.get('nodes', []) if 'mesh' in n]),
        'materials': len(mats),
        'primitives': sum(len(m.get('primitives', [])) for m in j.get('meshes', [])),
        'baseColorTex': sum(1 for m in mats if m.get('pbrMetallicRoughness', {}).get('baseColorTexture')),
        'normalTex': sum(1 for m in mats if m.get('normalTexture')),
        'images': len(j.get('images', [])),
        'externalImages': sum(1 for im in j.get('images', []) if im.get('uri')),
        'alphaMASK': sum(1 for m in mats if m.get('alphaMode') == 'MASK'),
        'alphaBLEND': sum(1 for m in mats if m.get('alphaMode') == 'BLEND'),
        'sha256': hashlib.sha256(b).hexdigest(),
        'bbox': {'min': [round(min(xs), 2), round(min(ys), 2), round(min(zs), 2)],
                 'max': [round(max(xs), 2), round(max(ys), 2), round(max(zs), 2)]},
    }
    return st

if __name__ == '__main__':
    print(json.dumps(stats(sys.argv[1]), ensure_ascii=False, indent=2))