# -*- coding: utf-8 -*-
import json, os, struct, sys
BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(BASE, '..', '..', '..', '..', '..'))
ids = ['doumugong', 'jingshiyu', 'hutian']
bad = 0
for idn in ids:
    lp = os.path.join(ROOT, 'public', 'v2', 'layout', idn + '.json')
    gp = os.path.join(ROOT, 'public', 'v2', 'models', 'landmarks', idn + '.glb')
    l = json.load(open(lp, encoding='utf-8'))
    b = open(gp, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl].decode('utf-8'))
    tris = 0
    for m in j.get('meshes', []):
        for p in m.get('primitives', []):
            tris += j['accessors'][p['indices']]['count'] // 3 if 'indices' in p else j['accessors'][p['attributes']['POSITION']]['count'] // 3
    ms = j.get('materials', [])
    bc = sum(1 for m in ms if m.get('pbrMetallicRoughness', {}).get('baseColorTexture'))
    nm = sum(1 for m in ms if m.get('normalTexture'))
    ext = [im for im in j.get('images', []) if im.get('uri') and not im['uri'].startswith('data:')]
    fails = []
    if not (tris >= 25000): fails.append('tris<25k')
    if bc == 0: fails.append('no baseColor')
    if nm == 0: fails.append('no normal')
    if ext: fails.append('external images %d' % len(ext))
    if abs(l['stats']['triangles'] - tris) / tris > 0.02: fails.append('stats tri mismatch %s vs %s' % (l['stats']['triangles'], tris))
    if l['stats']['bytes'] != len(b): fails.append('bytes mismatch %s vs %s' % (l['stats']['bytes'], len(b)))
    if l['glb'] != 'v2/models/landmarks/' + idn + '.glb': fails.append('glb path')
    if l['units'] != 'm': fails.append('units')
    if not (2 <= len(l['cameras']) <= 5): fails.append('cameras')
    for c in l['cameras']:
        if c['position'][1] < c['target'][1] - 1e-6: fails.append('camera below target: ' + c['id'])
        if abs(c['position'][0] - c['target'][0]) + abs(c['position'][2] - c['target'][2]) < 0.5: fails.append('camera too vertical: ' + c['id'])
    for r in l['references']:
        if not os.path.exists(os.path.join(ROOT, r['file'])): fails.append('missing ref ' + r['file'])
    name = l['name']
    for w in ('M1', 'M2', 'v2', '样板'):
        if w in name: fails.append('name contains ' + w)
    if 'v2' in json.dumps(l, ensure_ascii=False).replace('v2/models', '').replace('v2/layout', '').replace('v2', '') is None: pass
    print(idn, 'tris', tris, 'bytes', len(b), 'bc', bc, 'n', nm, 'cams', len(l['cameras']), 'refs', len(l['references']), 'FAILS:', fails or 'none')
    if fails: bad += 1
print('AUDIT', 'PASS' if bad == 0 else 'FAIL %d' % bad)
sys.exit(0 if bad == 0 else 1)
