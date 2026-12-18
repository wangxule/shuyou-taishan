import bpy, math
cd = bpy.data.cameras.new('c1'); cd.sensor_fit='VERTICAL'; cd.angle=math.radians(34)
print('VERT angle', math.degrees(cd.angle), 'ax', math.degrees(cd.angle_x), 'ay', math.degrees(cd.angle_y), 'lens', cd.lens, 'sensor', cd.sensor_width, cd.sensor_height)
cd2 = bpy.data.cameras.new('c2'); cd2.lens=33.13
print('LENS33 angle', math.degrees(cd2.angle), 'ax', math.degrees(cd2.angle_x), 'ay', math.degrees(cd2.angle_y), 'fit', cd2.sensor_fit)
sc = bpy.context.scene; sc.render.resolution_x=720; sc.render.resolution_y=405
print('scene aspect', sc.render.resolution_x/sc.render.resolution_y)