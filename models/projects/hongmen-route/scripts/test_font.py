import bpy
fonts = {'xing': r'C:/Windows/Fonts/STXINGKA.TTF', 'song': r'C:/Windows/Fonts/STSONG.TTF', 'kai': r'C:/Windows/Fonts/simkai.ttf'}
for fn, p in fonts.items():
  for res in (1, 2, 4, 6):
    f = bpy.data.fonts.load(p)
    c = bpy.data.curves.new('t', 'FONT'); c.body = '五岳独尊'; c.font = f; c.size = 1.0; c.resolution_u = res; c.extrude = 0.0; c.align_x='CENTER'; c.align_y='CENTER'
    o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update()
    m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    print('RES', fn, res, len(m.vertices), len(m.polygons), 'dims', tuple(round(x,2) for x in o.dimensions))
    bpy.data.objects.remove(o, do_unlink=True)
# decimate test
f = bpy.data.fonts.load(fonts['xing']); c = bpy.data.curves.new('t', 'FONT'); c.body = '五岳独尊'; c.font = f; c.size = 1.0; c.resolution_u = 2; c.extrude = 0.0; c.align_x='CENTER'; c.align_y='CENTER'
o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update()
bpy.context.view_layer.objects.active = o; o.select_set(True)
md = o.modifiers.new('d', 'DECIMATE'); md.ratio = 0.25
dg = bpy.context.evaluated_depsgraph_get(); m = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
print('DEC', len(m.vertices), len(m.polygons))