import bpy, os, json, struct
out = os.path.dirname(os.path.abspath(__file__)) + r"\renders\looktest"
os.makedirs(out, exist_ok=True)
# make tiny test image
img = bpy.data.images.new("testimg", 64, 64)
px = [0.5,0.5,0.5,1.0]*64*64; img.pixels = px; img.filepath_raw = os.path.join(out,"t.png"); img.file_format="PNG"; img.save()
bpy.ops.mesh.primitive_plane_add(size=2)
ob = bpy.context.object
me = ob.data
uv = me.uv_layers.new(name="UVMap")
for i,d in enumerate(uv.data): d.uv = (i%2, i//2)
me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
m = bpy.data.materials.new("test_mat"); m.use_nodes=True
nt=m.node_tree; bs=nt.nodes["Principled BSDF"]
tex=nt.nodes.new("ShaderNodeTexImage"); tex.image=bpy.data.images.load(os.path.join(out,"t.png"))
vc=nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name="Col"
mix=nt.nodes.new("ShaderNodeMixRGB"); mix.blend_type="MULTIPLY"; mix.inputs[0].default_value=1.0
nt.links.new(tex.outputs["Color"], mix.inputs[1]); nt.links.new(vc.outputs["Color"], mix.inputs[2]); nt.links.new(mix.outputs[0], bs.inputs["Base Color"])
nimg = bpy.data.images.load(os.path.join(out,"t.png")); nimg.colorspace_settings.name="Non-Color"
ntex = nt.nodes.new("ShaderNodeTexImage"); ntex.image=nimg; ntex.image.colorspace_settings.name="Non-Color"
nmap = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"]); nt.links.new(nmap.outputs["Normal"], bs.inputs["Normal"])
me.materials.append(m)
# alpha material test
m2 = bpy.data.materials.new("alpha_mat"); m2.use_nodes=True
nt2=m2.node_tree; bs2=nt2.nodes["Principled BSDF"]
it=nt2.nodes.new("ShaderNodeTexImage"); it.image=bpy.data.images.load(os.path.join(out,"t.png"))
nt2.links.new(it.outputs["Color"], bs2.inputs["Base Color"]); nt2.links.new(it.outputs["Alpha"], bs2.inputs["Alpha"])
try: m2.blend_method = "CLIP"
except Exception as e: print("blend_method err", e)
try: m2.surface_render_method="DITHERED"
except Exception as e: print("srm err", e)
try: print("alpha_threshold attr", m2.alpha_threshold)
except Exception as e: print(e)
# assign m2 to a second quad
bpy.ops.mesh.primitive_plane_add(size=1, location=(2,0,0)); ob2=bpy.context.object; ob2.data.materials.append(m2)
glb = os.path.join(out,"probe.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_apply=True, export_yup=True)
b=open(glb,"rb").read(); jl=struct.unpack("<I", b[12:16])[0]; j=json.loads(b[20:20+jl])
print("MATS", json.dumps(j["materials"])[:1200])
print("PRIMS", json.dumps(j["meshes"])[:800])
print("IMAGES", len(j.get("images",[])), "TEXTURES", len(j.get("textures",[])))