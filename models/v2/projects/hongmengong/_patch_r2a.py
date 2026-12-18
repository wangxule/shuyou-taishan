# -*- coding: utf-8 -*-
import io, re
f = r"D:\project\opensource\shuyou-taishan\models\v2\projects\hongmengong\\build.py"
s = io.open(f, encoding="utf-8").read()

# 1. replace mat() texture block with albedo + normal + roughness PBR
start = s.index('    tp = os.path.join(TEX_DIR, "surf_" + name + ".png")')
end = s.index('    m.diffuse_color = (rgb[0], rgb[1], rgb[2], 1.0)', start)
new_block = '''    tp = os.path.join(TEX_DIR, "surf_" + name + ".png")
    if b is not None and os.path.exists(tp):
        tn = m.node_tree.nodes.new("ShaderNodeTexImage")
        tn.image = bpy.data.images.load(tp)
        tn.extension = 'REPEAT'
        m.node_tree.links.new(tn.outputs["Color"], b.inputs["Base Color"])
        npth = os.path.join(TEX_DIR, "surf_" + name + "_n.png")
        if os.path.exists(npth):
            imn = bpy.data.images.load(npth)
            imn.colorspace_settings.name = 'Non-Color'
            nn = m.node_tree.nodes.new("ShaderNodeTexImage")
            nn.image = imn
            nn.extension = 'REPEAT'
            nmap = m.node_tree.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = 1.0
            m.node_tree.links.new(nn.outputs["Color"], nmap.inputs["Color"])
            m.node_tree.links.new(nmap.outputs["Normal"], b.inputs["Normal"])
        rpth = os.path.join(TEX_DIR, "surf_" + name + "_r.png")
        if os.path.exists(rpth):
            imr = bpy.data.images.load(rpth)
            imr.colorspace_settings.name = 'Non-Color'
            rn = m.node_tree.nodes.new("ShaderNodeTexImage")
            rn.image = imr
            rn.extension = 'REPEAT'
            m.node_tree.links.new(rn.outputs["Color"], b.inputs["Roughness"])
'''
s = s[:start] + new_block + s[end:]

# 2. texmat(): add normal map for plaques / steles / couplets
old_tx = '''    t.extension = 'CLIP'
    m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    m.diffuse_color = (0.45, 0.42, 0.36, 1.0)'''
new_tx = '''    t.extension = 'CLIP'
    m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    npath = os.path.join(TEX_DIR, key + "_n.png")
    if os.path.exists(npath):
        imn = bpy.data.images.load(npath)
        imn.colorspace_settings.name = 'Non-Color'
        nn = m.node_tree.nodes.new("ShaderNodeTexImage")
        nn.image = imn
        nn.extension = 'CLIP'
        nmap = m.node_tree.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 1.0
        m.node_tree.links.new(nn.outputs["Color"], nmap.inputs["Color"])
        m.node_tree.links.new(nmap.outputs["Normal"], b.inputs["Normal"])
    m.diffuse_color = (0.45, 0.42, 0.36, 1.0)'''
assert old_tx in s
s = s.replace(old_tx, new_tx)

# 3. swap couplet columns: 上联 (素王...) on the RIGHT/east, 下联 on the LEFT/west
old_cp = '''    textured_quad("04_ArchGroup", "Couplet_South", -1.72, gy + 2.55, zc + 0.21, 0.30, 1.88, "S", "couplet_south")
    textured_quad("04_ArchGroup", "Couplet_North", 1.72, gy + 2.55, zc + 0.21, 0.30, 1.88, "S", "couplet_north")'''
new_cp = '''    # 上联 素王獨步傳千古 on the RIGHT (east) column, 下联 聖主遙臨慶萬年 on the LEFT (west)
    textured_quad("04_ArchGroup", "Couplet_ShangLian_East", 1.72, gy + 2.55, zc + 0.21, 0.30, 1.88, "S", "couplet_south")
    textured_quad("04_ArchGroup", "Couplet_XiaLian_West", -1.72, gy + 2.55, zc + 0.21, 0.30, 1.88, "S", "couplet_north")'''
assert old_cp in s
s = s.replace(old_cp, new_cp)

io.open(f, "w", encoding="utf-8", newline="\n").write(s)
print("build.py patched for PBR maps + couplet swap")
