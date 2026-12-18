import json, struct, os, shutil, math
from PIL import Image
ROOT = r'D:/project/opensource/shuyou-taishan'
PROJ = os.path.join(ROOT, 'models', 'projects', 'hongmen-route')
src = os.path.join(PROJ, 'deliverables', 'hongmen-route.glb')
dst = os.path.join(ROOT, 'public', 'models', 'hongmen-route.glb')
os.makedirs(os.path.dirname(dst), exist_ok=True)
shutil.copyfile(src, dst)
data = open(dst, 'rb').read()
magic, version, length = struct.unpack_from('<4sII', data, 0)
assert magic == b'glTF' and version == 2 and length == len(data), (magic, version, length, len(data))
off = 12; jchunk = None; bchunk = None
while off < len(data):
    clen, ctype = struct.unpack_from('<II', data, off); body = data[off+8:off+8+clen]
    if ctype == 0x4E4F534A: jchunk = json.loads(body.decode('utf-8'))
    elif ctype == 0x004E4942: bchunk = body
    off += 8 + clen
j = jchunk
print('GLB bytes', len(data), 'json chunk', len(json.dumps(j)), 'bin', len(bchunk or b''))
print('asset', j.get('asset'))
print('scenes', len(j.get('scenes', [])), 'nodes', len(j.get('nodes', [])), 'meshes', len(j.get('meshes', [])), 'materials', len(j.get('materials', [])), 'textures', len(j.get('textures', [])), 'images', len(j.get('images', [])))
prims = [p for m in j['meshes'] for p in m['primitives']]
print('primitives', len(prims), 'modes', sorted(set(p.get('mode', 4) for p in prims)))
attribs = set(); tris = 0; verts = 0; has_color = 0; missing_normal = 0
for p in prims:
    attribs |= set(p['attributes'].keys())
    if 'COLOR_0' in p['attributes']: has_color += 1
    if 'NORMAL' not in p['attributes']: missing_normal += 1
    if 'indices' in p: tris += j['accessors'][p['indices']]['count'] // 3
    else: tris += j['accessors'][p['attributes']['POSITION']]['count'] // 3
    verts += j['accessors'][p['attributes']['POSITION']]['count']
print('attributes', sorted(attribs), 'COLOR_0 prims', has_color, 'missing normals', missing_normal)
print('tris', tris, 'accessor verts', verts)
# bbox from POSITION accessor min/max (glTF Y-up coords)
mins=[1e9]*3; maxs=[-1e9]*3
for p in prims:
    a = j['accessors'][p['attributes']['POSITION']]
    for k in range(3):
        mins[k]=min(mins[k], a['min'][k]); maxs[k]=max(maxs[k], a['max'][k])
print('gltf bbox min', [round(v,3) for v in mins], 'max', [round(v,3) for v in maxs])
print('extensionsUsed', j.get('extensionsUsed'), 'required', j.get('extensionsRequired'))
print('cameras', len(j.get('cameras', [])), 'lights', j.get('extensions', {}).get('KHR_lights_punctual'))
mats = j['materials']
print('mat sample', json.dumps(mats[0], ensure_ascii=False)[:400])
print('alpha modes', sorted(set(m.get('alphaMode','OPAQUE') for m in mats)))
print('doubleSided count', sum(1 for m in mats if m.get('doubleSided')), '/', len(mats))
# nodes list with names
print('node names', [n.get('name') for n in j['nodes']][:40])
# copy review image
hero = os.path.join(PROJ, 'renders', 'hero-overview.png')
im = Image.open(hero).convert('RGB'); im.save(os.path.join(ROOT, 'public', 'models', 'route-review.jpg'), quality=92, subsampling=1)
print('review jpg', os.path.getsize(os.path.join(ROOT,'public','models','route-review.jpg')), im.size)
# write data/model-route.json
pr = json.load(open(os.path.join(PROJ, 'plan.json'), encoding='utf-8'))
rr = json.load(open(os.path.join(PROJ, 'references', 'reference.json'), encoding='utf-8'))
proj = json.load(open(os.path.join(PROJ, 'project.json'), encoding='utf-8'))
out = {'id':'hongmen-route','title':'红门御道 · 二十六站 — 泰山长卷沙盘','file':'models/hongmen-route.glb','triangles':tris,'vertices':verts,'objects':len(j['nodes']),'materials':len(mats),'bytes':len(data),'builtAt':'2026-12-18T14:22:29+08:00','iterations':4,'planParts':len(pr.get('parts',[])),'evidence':len(pr.get('evidence',[])),'referenceCount':len(rr.get('sources',[])),'notes':'EEVEE hero preview at public/models/route-review.jpg; 26 stop cameras validated in models/projects/hongmen-route/renders/cam-check/contact-sheet.jpg; 787 stair treads; vertex-coloured terrain (COLOR_0); 0 textures; 26 stations. GLB 6.16 MB (<15 MB target — efficient, no textures).', 'projectDir':'models/projects/hongmen-route', 'reviewImage':'models/route-review.jpg', 'layout':'models/route-layout.json'}
json.dump(out, open(os.path.join(ROOT, 'data', 'model-route.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('model-route.json written', out['triangles'], out['vertices'], out['objects'], out['materials'], out['bytes'])