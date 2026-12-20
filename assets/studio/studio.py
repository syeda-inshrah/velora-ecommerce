"""Velora product studio.

Models every Velora product procedurally and path-traces it with Cycles, so all imagery in
public/images is original, owned and consistently lit. No stock or third-party pictures.

Usage (bpy 4.0 on Python 3.10):
  python studio.py stills OUT_DIR [--only slug,slug] [--draft]
  python studio.py day OUT_DIR [--frames 14] [--portrait] [--draft] [--start N]

Scene scale: 1 unit = 10 cm.
"""
import argparse
import math
import os
import random
import sys

import bpy
from mathutils import Vector, noise

R = random.Random(7)


# ---------------------------------------------------------------- materials
def srgb(hex_):
    h = hex_.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def mat(name, color="#ffffff", rough=0.6, **kw):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Roughness"].default_value = rough
    for k, v in kw.items():
        key = k.replace("_", " ")
        b.inputs[key].default_value = v
    return m


def nodes(m):
    nt = m.node_tree
    return nt, nt.nodes["Principled BSDF"], nt.nodes.new, nt.links.new


def coords(nt, scale=(1, 1, 1)):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    return mp.outputs["Vector"]


def ramp(nt, stops, fac):
    r = nt.nodes.new("ShaderNodeValToRGB")
    els = r.color_ramp.elements
    while len(els) < len(stops):
        els.new(0.5)
    for e, (p, c) in zip(els, stops):
        e.position = p
        e.color = srgb(c)
    nt.links.new(fac, r.inputs["Fac"])
    return r.outputs["Color"]


def bump(nt, b, height, strength=0.2, dist=0.02):
    n = nt.nodes.new("ShaderNodeBump")
    n.inputs["Strength"].default_value = strength
    n.inputs["Distance"].default_value = dist
    nt.links.new(height, n.inputs["Height"])
    nt.links.new(n.outputs["Normal"], b.inputs["Normal"])


def noise_tex(nt, vec, scale=5, detail=6, rough=0.55):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    nt.links.new(vec, n.inputs["Vector"])
    return n.outputs["Fac"]


def plaster(color):
    m = mat("plaster", color, 0.92)
    nt, b, *_ = nodes(m)
    f = noise_tex(nt, coords(nt), 1.6, 10, 0.62)
    bump(nt, b, f, 0.18, 0.12)
    return m


def ceramic(color, speck=None, rough=0.42, coat=0.15):
    m = mat("ceramic", color, rough)
    nt, b, new, link = nodes(m)
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.3
    v = coords(nt)
    if speck:
        f = noise_tex(nt, v, 26, 2, 0.4)
        link(ramp(nt, [(0.0, speck), (0.30, speck), (0.34, color), (1.0, color)], f), b.inputs["Base Color"])
    bump(nt, b, noise_tex(nt, v, 3.5, 4), 0.12, 0.05)
    return m


def weave(color, dark, scale=34, sheen=0.35, strength=0.5, axes=("X", "Y")):
    """Plain-weave cloth: two crossing thread waves, with slubby colour variation."""
    m = mat("weave", color, 0.95)
    nt, b, new, link = nodes(m)
    b.inputs["Sheen Weight"].default_value = sheen
    v = coords(nt)
    outs = []
    for ax in axes:
        w = new("ShaderNodeTexWave")
        w.bands_direction = ax
        w.inputs["Scale"].default_value = scale / 3.2
        w.inputs["Distortion"].default_value = 0.9
        w.inputs["Detail"].default_value = 2
        w.inputs["Detail Scale"].default_value = 1.2
        link(v, w.inputs["Vector"])
        outs.append(w.outputs["Fac"])
    mx = new("ShaderNodeMath")
    mx.operation = "MAXIMUM"
    link(outs[0], mx.inputs[0])
    link(outs[1], mx.inputs[1])
    slub = noise_tex(nt, coords(nt, (1.4, 12, 12)), 3, 6)
    mul = new("ShaderNodeMath")
    mul.operation = "MULTIPLY_ADD"
    link(mx.outputs[0], mul.inputs[0])
    mul.inputs[1].default_value = 0.45
    link(slub, mul.inputs[2])
    link(ramp(nt, [(0.35, dark), (0.95, color)], mul.outputs[0]), b.inputs["Base Color"])
    bump(nt, b, mx.outputs[0], strength, 0.018)
    return m


def wood(light="#c79a66", dark="#8a5f38", along="X", scale=1.0, rough=0.5):
    m = mat("wood", light, rough)
    nt, b, new, link = nodes(m)
    s = [5.0 * scale] * 3
    s["XYZ".index(along)] = 0.35 * scale
    v = coords(nt, tuple(s))
    grain = noise_tex(nt, v, 2.2, 9, 0.62)
    s2 = [38.0 * scale] * 3
    s2["XYZ".index(along)] = 1.2 * scale
    pores = noise_tex(nt, coords(nt, tuple(s2)), 2.0, 3)
    mixn = new("ShaderNodeMath")
    mixn.operation = "MULTIPLY_ADD"
    link(pores, mixn.inputs[0])
    mixn.inputs[1].default_value = 0.35
    link(grain, mixn.inputs[2])
    link(ramp(nt, [(0.48, dark), (0.62, light), (0.78, dark), (0.9, light)], mixn.outputs[0]), b.inputs["Base Color"])
    bump(nt, b, mixn.outputs[0], 0.16, 0.02)
    return m


def brass():
    m = mat("brass", "#b48a4a", 0.28, Metallic=1.0)
    nt, b, *_ = nodes(m)
    bump(nt, b, noise_tex(nt, coords(nt, (1, 60, 60)), 6, 2), 0.04, 0.01)
    return m


def leather(color, dark):
    m = mat("leather", color, 0.55)
    nt, b, new, link = nodes(m)
    v = coords(nt)
    vo = new("ShaderNodeTexVoronoi")
    vo.inputs["Scale"].default_value = 22
    link(v, vo.inputs["Vector"])
    f = noise_tex(nt, v, 2.2, 6)
    link(ramp(nt, [(0.3, dark), (0.7, color)], f), b.inputs["Base Color"])
    bump(nt, b, vo.outputs["Distance"], 0.16, 0.02)
    return m


def glass(tint="#f4fbf7", rough=0.0):
    m = mat("glass", tint, rough, IOR=1.46)
    m.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 1.0
    return m


def emitter(name, color, strength):
    m = mat(name, color, 1.0)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Emission Color"].default_value = srgb(color)
    b.inputs["Emission Strength"].default_value = strength
    return m


# ---------------------------------------------------------------- geometry
def mesh(name, verts, faces, material, smooth=True, loc=(0, 0, 0), rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    me.materials.append(material)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return ob


def subsurf(ob, levels=2):
    s = ob.modifiers.new("sub", "SUBSURF")
    s.levels = levels
    s.render_levels = levels
    return ob


def lathe(name, profile, material, seg=48, levels=2, loc=(0, 0, 0), rot=(0, 0, 0), wobble=0.0):
    """Revolve (r, z) points; a point with r == 0 closes the surface at the axis."""
    verts, rings, faces = [], [], []
    for r, z in profile:
        if r == 0:
            rings.append([len(verts)])
            verts.append((0, 0, z))
            continue
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            k = 1 + wobble * noise.noise(Vector((math.cos(a), math.sin(a), z * 1.3)))
            ring.append(len(verts))
            verts.append((r * k * math.cos(a), r * k * math.sin(a), z))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(a) == 1 and len(b) > 1:
                faces.append((a[0], b[j], b[i]))
            elif len(b) == 1 and len(a) > 1:
                faces.append((a[i], a[j], b[0]))
            elif len(a) > 1:
                faces.append((a[i], a[j], b[j], b[i]))
    return subsurf(mesh(name, verts, faces, material, loc=loc, rot=rot), levels)


def box(name, size, material, bevel=0.04, seg=5, loc=(0, 0, 0), rot=(0, 0, 0)):
    x, y, z = (s / 2 for s in size)
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    ob = mesh(name, v, f, material, loc=loc, rot=rot)
    if bevel:
        b = ob.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = seg
        b.harden_normals = False
    return ob


def rounded_plan(w, d, r, n=10):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def slab(name, w, d, h, r, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.02):
    """Rounded-corner plate."""
    p = rounded_plan(w, d, r)
    n = len(p)
    verts = [(x, y, 0) for x, y in p] + [(x, y, h) for x, y in p]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    ob = mesh(name, verts, faces, material, loc=loc, rot=rot)
    b = ob.modifiers.new("bevel", "BEVEL")
    b.width = bevel
    b.segments = 4
    b.angle_limit = math.radians(50)
    ob.data.use_auto_smooth = True
    ob.data.auto_smooth_angle = math.radians(50)
    return ob


def tube(name, pts, radius, material, cyclic=False, res=6, loc=(0, 0, 0), rot=(0, 0, 0), flat=None):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    sp = cu.splines.new("NURBS")
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        rad = c[3] if len(c) > 3 else 1
        p.co = (c[0], c[1], c[2], 1)
        p.radius = rad
    sp.use_endpoint_u = not cyclic
    sp.use_cyclic_u = cyclic
    sp.order_u = 4
    sp.resolution_u = 12
    if flat:
        cu.extrude = flat
        cu.bevel_depth = radius
    else:
        cu.bevel_depth = radius
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    cu.materials.append(material)
    ob.location = loc
    ob.rotation_euler = rot
    return ob


def group(fn, loc=(0, 0, 0), rot=0.0, scale=1.0):
    """Run a builder, then parent everything it created to one empty."""
    before = set(bpy.data.objects)
    fn()
    e = bpy.data.objects.new("group", None)
    bpy.context.collection.objects.link(e)
    for o in set(bpy.data.objects) - before - {e}:
        if o.parent is None:
            o.parent = e
    e.location = loc
    e.rotation_euler = (0, 0, math.radians(rot))
    e.scale = (scale,) * 3
    return e


# ---------------------------------------------------------------- products
def mug(color="#d9cfbd", speck="#6f5d47"):
    body = ceramic(color, speck)
    lathe("mug", [
        (0, 0.03), (0.30, 0.03), (0.33, 0.0), (0.36, 0.0), (0.40, 0.04), (0.445, 0.20), (0.455, 0.50), (0.45, 0.82),
        (0.452, 0.90), (0.440, 0.925), (0.42, 0.915), (0.412, 0.82), (0.415, 0.5), (0.40, 0.22), (0.34, 0.10), (0, 0.09),
    ], body, wobble=0.012)
    pts = [(0.40, 0, 0.74), (0.52, 0, 0.78), (0.70, 0, 0.74), (0.77, 0, 0.56), (0.74, 0, 0.36), (0.60, 0, 0.23), (0.41, 0, 0.22)]
    tube("handle", pts, 0.058, body)
    coffee = mat("coffee", "#2a160c", 0.08)
    lathe("coffee", [(0, 0.76), (0.40, 0.76), (0.412, 0.765)], coffee, levels=1)


def vase():
    m = ceramic("#8d8670", "#4d4a3a", rough=0.75, coat=0.0)
    lathe("vase", [
        (0, 0.04), (0.34, 0.04), (0.38, 0.0), (0.42, 0.02), (0.60, 0.25), (0.78, 0.62), (0.80, 0.98), (0.66, 1.36),
        (0.40, 1.62), (0.235, 1.80), (0.20, 2.02), (0.24, 2.20), (0.29, 2.27), (0.275, 2.30), (0.25, 2.28), (0.19, 2.16),
        (0.16, 2.0), (0.19, 1.8), (0.3, 1.6),
    ], m, wobble=0.02)


def branch(height=4.6, seed=3):
    """A dry branch with seed heads, for styling the vase."""
    rr = random.Random(seed)
    stem = mat("stem", "#5b4630", 0.8)
    head = mat("head", "#b79c74", 0.95)
    for s in range(3):
        lean = (-0.5 + s * 0.62) + rr.uniform(-.1, .1)
        ly = rr.uniform(-0.35, 0.35)
        h = height * (1 - 0.14 * s)
        pts = []
        for i in range(9):
            t = i / 8
            pts.append((lean * 1.5 * t ** 1.8 + rr.uniform(-.03, .03), ly * t ** 1.5, 0.4 + (h - 0.4) * t, 1 - 0.7 * t))
        tube("stem", pts, 0.022, stem, res=3)
        for i in range(26):
            t = 0.52 + 0.48 * i / 26
            k = t * 8
            a, b = pts[min(8, int(k))], pts[min(8, int(k) + 1)]
            f = k - int(k)
            x, y, z = (a[j] + (b[j] - a[j]) * f for j in range(3))
            ang = rr.uniform(0, 6.28)
            ln = rr.uniform(0.12, 0.36) * (1.25 - t * .55)
            tip = (x + math.cos(ang) * ln, y + math.sin(ang) * ln, z + ln * 0.9)
            tube("twig", [(x, y, z), ((x + tip[0]) / 2, (y + tip[1]) / 2, z + ln * 0.35), tip], 0.007, stem, res=2)
            lathe("seed", [(0, 0), (0.026, 0.02), (0.034, 0.06), (0.018, 0.11), (0, 0.125)], head, seg=8, levels=1,
                  loc=tip, rot=(rr.uniform(-.6, .6), rr.uniform(-.6, .6), 0))


def throw(color="#c9b79c", dark="#93805f"):
    """One long cloth, folded back and forth; the layered edge faces the camera."""
    w, layers, t = 3.0, 6, 0.135
    path = []
    for i in range(layers):
        z = 0.07 + i * t
        n = 26
        xs = [(-w / 2 + w * k / n) for k in range(n + 1)]
        if i % 2:
            xs.reverse()
        for x in xs:
            path.append((x, z))
        if i < layers - 1:
            side = 1 if i % 2 == 0 else -1
            for k in range(1, 6):
                a = -math.pi / 2 + math.pi * k / 6
                path.append((side * (w / 2 + math.cos(a) * t * 0.75), z + t / 2 + math.sin(a) * t / 2))
    ny = 34
    d = 2.1
    verts = []
    for j in range(ny + 1):
        y = -d / 2 + d * j / ny
        for i, (x, z) in enumerate(path):
            n1 = noise.noise(Vector((x * 0.9, y * 0.9, 1.7))) * 0.11 * (z / 0.8) + noise.noise(Vector((x * 2.6, y * 2.4, z * 5))) * 0.020
            ex = noise.noise(Vector((z * 5, y * 1.5, 4))) * 0.06
            sag = -0.05 * (abs(x) / (w / 2)) ** 3 * (z / 0.8)
            verts.append((x + ex, y + noise.noise(Vector((x * 1.1, z * 9, 8))) * 0.05, max(0.05, z + n1 + sag)))
    m = len(path)
    faces = [(j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i) for j in range(ny) for i in range(m - 1)]
    cloth = weave(color, dark, scale=26)
    ob = mesh("throw", verts, faces, cloth)
    so = ob.modifiers.new("solid", "SOLIDIFY")
    so.thickness = 0.075
    so.offset = 0
    subsurf(ob, 1)
    # fringe along the loose end of the top layer
    yarn = mat("yarn", color, 0.95)
    for k in range(64):
        y = -d / 2 + d * (k + 0.5) / 64
        x0, z0 = path[-1]
        z0 += noise.noise(Vector((x0 * .9, y * .9, 1.7))) * 0.11
        s = -1 if x0 < 0 else 1
        ln = 0.34 + R.uniform(-.04, .05)
        wob = R.uniform(-.05, .05)
        tube("fr", [(x0 - s * .04, y, z0 - .03), (x0 + s * .08, y + wob * .3, z0 - .04), (x0 + s * .13, y + wob, z0 - ln * .5), (x0 + s * .12, y + wob * 1.5, z0 - ln)],
             0.013, yarn, res=2)


def tray():
    oak = wood(along="X")
    w, d, h, r, t = 3.4, 1.7, 0.30, 0.32, 0.085
    outer, inner = rounded_plan(w, d, r), rounded_plan(w - 2 * t, d - 2 * t, r - t)
    n = len(outer)
    lv = [[(x, y, 0.0) for x, y in outer], [(x, y, h) for x, y in outer], [(x, y, h) for x, y in inner], [(x, y, 0.09) for x, y in inner]]
    verts = [v for ring in lv for v in ring]
    faces = [tuple(reversed(range(n))), tuple(range(3 * n, 4 * n))]
    for k in range(3):
        faces += [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for i in range(n)]
    ob = mesh("tray", verts, faces, oak)
    b = ob.modifiers.new("bevel", "BEVEL")
    b.width, b.segments, b.angle_limit = 0.022, 4, math.radians(50)
    ob.data.use_auto_smooth = True
    ob.data.auto_smooth_angle = math.radians(50)
    box("divider", (0.06, d - 2 * t, 0.17), oak, 0.015, loc=(0.62, 0, 0.16))


def tray_styled():
    tray()
    group(pen, (-0.55, 0.12, 0.155), 8)
    stone = ceramic("#7d8072", "#5a5c50", rough=0.8, coat=0)
    for x, y, s in ((1.02, 0.18, .2), (1.25, -0.28, .15)):
        lathe("pebble", [(0, 0), (s * .8, 0.01), (s, s * .35), (s * .75, s * .72), (0, s * .8)], stone, loc=(x, y, 0.09), wobble=.25)
    clip = brass()
    for k in range(3):
        a = k * 1.1
        pts = [(math.cos(q) * (.11 if q < 3.14 else .085), math.sin(q) * .05 + (0.05 if 1.57 < q < 4.7 else -.05), 0) for q in [i * .5 for i in range(12)]]
        tube("clip", pts, 0.008, clip, res=3, loc=(.95 + k * .16, -.5 + k * .06, 0.105), rot=(0, 0, a))


def notebook(color="#a7a79b", speck="#55564d"):
    cover = ceramic(color, speck, rough=0.9, coat=0)
    w, d, t = 1.45, 2.05, 0.24
    slab("back", w, d, 0.03, 0.09, cover, bevel=0.008)
    paper = mat("paper", "#efe7d6", 0.95)
    nt, b, *_ = nodes(paper)
    f = noise_tex(nt, coords(nt, (0.2, 0.2, 90)), 2, 2)
    nt.links.new(ramp(nt, [(0.35, "#cfc4ac"), (0.6, "#f2ebdc")], f), b.inputs["Base Color"])
    slab("pages", w - 0.07, d - 0.08, t - 0.06, 0.07, paper, loc=(-0.015, 0, 0.03), bevel=0.004)
    slab("cover", w, d, 0.03, 0.09, cover, loc=(0, 0, t - 0.03), bevel=0.008)
    box("spine", (0.05, d - 0.02, t - 0.005), cover, 0.02, loc=(-w / 2 + 0.018, 0, t / 2))
    band = mat("band", "#4a5540", 0.8)
    box("elastic", (0.055, d + 0.02, t + 0.02), band, 0.008, loc=(w / 2 - 0.24, 0, t / 2))
    rib = mat("ribbon", "#4a5540", 0.7)
    tube("ribbon", [(-0.1, -d / 2 + .1, t - .07), (-0.1, -d / 2 - .06, t - .09), (-0.06, -d / 2 - .22, 0.06), (0.02, -d / 2 - .42, 0.012)], 0.003, rib, flat=0.03, res=2)


def pen():
    """Lies along X, centred."""
    br = brass()
    rot = (0, math.pi / 2, 0)
    lathe("barrel", [(0, -0.70), (0.030, -0.69), (0.034, -0.66), (0.060, -0.46), (0.068, -0.40), (0.068, 0.16), (0.068, 0.2), (0.060, 0.205), (0.060, 0.225), (0.068, 0.23),
                     (0.068, 0.27), (0.066, 0.66), (0.060, 0.70), (0.034, 0.71), (0, 0.712)], br, levels=2, rot=rot)
    lathe("tip", [(0, -0.80), (0.010, -0.79), (0.026, -0.69), (0, -0.68)], mat("steel", "#d0d0d0", 0.2, Metallic=1.0), seg=24, rot=rot)
    box("clip", (0.46, 0.028, 0.012), br, 0.005, loc=(0.42, 0, 0.092))
    box("clipb", (0.03, 0.028, 0.04), br, 0.005, loc=(0.635, 0, 0.075))


def pen_on_block():
    stone = ceramic("#d8d0c0", "#9b917e", rough=0.85, coat=0)
    box("block", (0.9, 0.62, 0.34), stone, 0.03, loc=(0.25, 0, 0.17))
    g = group(pen, (0.12, 0.0, 0.46), 0, 1.12)
    g.rotation_euler = (0, math.radians(-12), math.radians(20))
    g.location = (0.02, 0.0, 0.50)


def candle(lit=True):
    pot = ceramic("#5d6a4b", "#3c4632", rough=0.5)
    lathe("pot", [(0, 0.02), (0.42, 0.02), (0.47, 0.0), (0.50, 0.04), (0.505, 0.12), (0.505, 0.86), (0.50, 0.92), (0.48, 0.925), (0.465, 0.90), (0.46, 0.5), (0.455, 0.14), (0, 0.10)], pot, wobble=.008)
    wax = mat("wax", "#efe2c6", 0.5)
    b = wax.node_tree.nodes["Principled BSDF"]
    b.inputs["Subsurface Weight"].default_value = 0.6
    b.inputs["Subsurface Radius"].default_value = (0.3, 0.18, 0.1)
    lathe("wax", [(0, 0.70), (0.12, 0.695), (0.30, 0.705), (0.44, 0.725), (0.458, 0.735), (0.458, 0.6)], wax)
    tube("wick", [(0, 0, 0.69), (0.004, 0, 0.76), (0.012, 0, 0.81), (0.03, 0, 0.845)], 0.014, mat("wick", "#1b1512", 0.9), res=3)
    if lit:
        flame = emitter("flame", "#ff9a3c", 7)
        lathe("flame", [(0, 0), (0.022, 0.02), (0.036, 0.07), (0.028, 0.14), (0.011, 0.205), (0, 0.25)], flame, seg=24, loc=(0.022, 0, 0.80))
        l = bpy.data.lights.new("flame", "POINT")
        l.energy, l.color, l.shadow_soft_size = 14, (1.0, 0.58, 0.26), 0.06
        o = bpy.data.objects.new("flamelight", l)
        o.location = (0.022, 0, 1.06)
        bpy.context.collection.objects.link(o)


def incense():
    m = ceramic("#3f423c", "#75766c", rough=0.7, coat=0.05)
    lathe("dish", [(0, 0.03), (0.5, 0.03), (0.56, 0.0), (0.62, 0.02), (0.90, 0.14), (1.0, 0.22), (1.0, 0.25), (0.97, 0.255), (0.86, 0.18), (0.6, 0.09), (0.3, 0.075), (0, 0.075)], m, wobble=.02)
    lathe("holder", [(0, 0.26), (0.02, 0.26), (0.03, 0.25), (0.10, 0.20), (0.13, 0.12), (0.14, 0.06), (0, 0.06)], m, loc=(-0.38, 0.05, 0))
    stick = mat("stick", "#6d4c33", 0.95)
    tube("stick", [(-0.38, 0.05, 0.2), (-0.14, 0.05, 1.0), (0.1, 0.05, 1.8), (0.28, 0.05, 2.4)], 0.018, stick, res=4)
    lathe("ember", [(0, 0), (0.019, 0.004), (0.019, 0.05), (0, 0.055)], emitter("ember", "#ff5a1c", 4), seg=12, loc=(0.278, 0.05, 2.39), rot=(0, .28, 0))
    ash = mat("ash", "#b8b2a6", 1)
    for _ in range(26):
        s = R.uniform(.008, .022)
        lathe("ash", [(0, 0), (s, s * .3), (0, s * .6)], ash, seg=6, levels=1, loc=(R.gauss(.2, .12), R.gauss(.02, .09), 0.083))


def pillow(color="#8b9478", dark="#59624a"):
    L, W, H = 2.4, 1.05, 0.30
    nx, ny = 72, 36
    cloth = weave(color, dark, scale=30, sheen=.4)
    for side in (1, -1):
        verts = []
        for j in range(ny + 1):
            for i in range(nx + 1):
                u, v = -1 + 2 * i / nx, -1 + 2 * j / ny
                e = max(0.0, (1 - abs(u) ** 5) * (1 - abs(v) ** 2.6)) ** 0.62
                pinch = 1 - 0.07 * (abs(u) ** 2) * (1 - abs(v)) - 0.0
                lump = noise.noise(Vector((u * 2.6, v * 1.7, 3 + side))) * 0.10
                wr = noise.noise(Vector((u * 13, v * 2.6, 9))) * 0.055 * (abs(v) ** 2 + abs(u) ** 6) * e
                x = u * L / 2 * (1 - 0.035 * (1 - e) * (1 - abs(v)))
                y = v * W / 2 * (1 - 0.05 * (1 - abs(u) ** 2) * 0) * pinch
                z = side * (H * e * (1 + lump) + wr) + 0.0
                verts.append((x, y, max(z, -0.20) + 0.21))
        m = nx + 1
        faces = []
        for j in range(ny):
            for i in range(nx):
                q = (j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i)
                faces.append(q if side == 1 else tuple(reversed(q)))
        subsurf(mesh("pillow", verts, faces, cloth), 1)
    tag = mat("label", "#efe8da", .9)
    box("label", (0.012, 0.17, 0.2), tag, 0.002, loc=(L / 2 + .07, 0.1, 0.2), rot=(0, 1.2, 0))


def bottle():
    g = glass()
    lathe("glass", [(0, 0.05), (0.30, 0.05), (0.34, 0.0), (0.38, 0.02), (0.405, 0.10), (0.405, 1.6), (0.39, 1.75), (0.30, 1.90), (0.235, 1.98), (0.225, 2.05), (0.225, 2.2),
                    (0.195, 2.2), (0.195, 2.04), (0.21, 1.96), (0.28, 1.87), (0.36, 1.74), (0.372, 1.6), (0.372, 0.16), (0.33, 0.11), (0, 0.11)], g, seg=64, levels=2)
    water = glass("#eaf5f2")
    water.node_tree.nodes["Principled BSDF"].inputs["IOR"].default_value = 1.33
    lathe("water", [(0, 0.115), (0.33, 0.115), (0.370, 0.165), (0.370, 1.28), (0.370, 1.30), (0.35, 1.295), (0, 1.295)], water, seg=64)
    oak = wood(along="Z", scale=1.2)
    lathe("cap", [(0, 2.12), (0.18, 2.12), (0.19, 2.12), (0.19, 2.21), (0.25, 2.21), (0.262, 2.22), (0.262, 2.46), (0.25, 2.48), (0.23, 2.485), (0, 2.485)], oak)
    sl = weave("#a79374", "#6f5e45", scale=30, axes=("Z", "X"))
    lathe("sleeve", [(0.41, 0.16), (0.425, 0.15), (0.43, 0.18), (0.432, 0.92), (0.425, 0.95), (0.41, 0.94)], sl, seg=64)


def organizer():
    canvas = weave("#5f6b4c", "#3a4430", scale=32)
    lea = leather("#8d5f3a", "#5d3b22")
    br = brass()
    w, d, h = 2.9, 1.85, 0.50
    ob = slab("pouch", w, d, h, 0.26, canvas, bevel=0.16)
    ob.modifiers["bevel"].segments = 8
    s = subsurf(ob, 1)
    s.name = "sub"
    # zip track and puller, around the front edge
    pl = [(x, y, h * .5) for x, y in rounded_plan(w + 0.012, d + 0.012, 0.27)]
    tube("zip", pl, 0.026, mat("tape", "#2f3628", .8), cyclic=True, res=3)
    pl2 = [(x, y, h * .5) for x, y in rounded_plan(w + 0.05, d + 0.05, 0.28)]
    tube("teeth", pl2, 0.012, br, cyclic=True, res=2)
    box("slider", (0.14, 0.05, 0.10), br, 0.015, loc=(0.75, -d / 2 - .045, h * .5))
    box("pull", (0.10, 0.03, 0.36), lea, 0.012, loc=(0.75, -d / 2 - .085, h * .5 - .17), rot=(-.12, 0, 0))
    # leather strap wrapped across the body
    for off, wd in ((-0.72, 0.22),):
        pts = rounded_plan(d + 0.03, h + 0.035, 0.17, 8)
        verts, faces = [], []
        for k, (yy, zz) in enumerate(pts):
            verts += [(off - wd / 2, yy, zz + h / 2), (off + wd / 2, yy, zz + h / 2)]
        n = len(pts)
        faces = [(2 * k, 2 * k + 1, 2 * ((k + 1) % n) + 1, 2 * ((k + 1) % n)) for k in range(n)]
        st = mesh("strap", verts, faces, lea)
        so = st.modifiers.new("solid", "SOLIDIFY")
        so.thickness = 0.035
        bv = st.modifiers.new("bevel", "BEVEL")
        bv.width, bv.segments, bv.angle_limit = 0.01, 2, math.radians(60)
    lathe("snap", [(0, 0.05), (0.05, 0.045), (0.07, 0.02), (0.075, 0)], br, seg=24, loc=(-0.72, -0.35, h + .02))
    slab("patch", 0.62, 0.30, 0.02, 0.04, lea, loc=(0.72, -0.42, h - 0.002), bevel=.006)


def luggage_tag():
    lea = leather("#9c6b43", "#68432a")
    lea2 = leather("#7c5233", "#523320")
    br = brass()
    slab("tagback", 1.15, 1.95, 0.045, 0.16, lea2, loc=(0, 0, 0.0), bevel=.012)
    slab("tagfront", 1.15, 1.95, 0.045, 0.16, lea, loc=(0, 0, 0.05), bevel=.012)
    slab("card", 0.80, 1.05, 0.012, 0.05, mat("card", "#f1ebdd", .9), loc=(0, -.28, 0.094), bevel=.002)
    line = mat("ink", "#8b8577", .9)
    for k in range(3):
        box("rule", (0.6, 0.008, 0.003), line, 0, loc=(0, -.12 - k * .18, 0.107))
    st = mat("thread", "#e2d3b5", .9)
    pl = rounded_plan(1.04, 1.84, 0.115, 6)
    for a, b in zip(pl, pl[1:] + pl[:1]):
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        k = max(1, round(ln / 0.066))
        for i in range(k):
            p, q = (i + .15) / k, (i + .8) / k
            if ln < .01:
                continue
            tube("st", [(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, 0.098) for s in (p, (p + q) / 2, q)], 0.0075, st, res=1)
    pts = [(math.cos(a) * .1, .78 + math.sin(a) * .1, 0.1) for a in [i * math.pi / 5 for i in range(10)]]
    tube("grommet", pts, 0.026, br, cyclic=True)
    lathe("hole", [(0, 0), (0.085, 0)], mat("hole", "#14100c", 1), seg=24, levels=1, loc=(0, .78, 0.0975))
    strap = [(0, .78, .10), (-.02, .95, .22), (-.22, 1.35, .16), (-.62, 1.65, .08), (-.98, 1.35, .07), (-.86, .86, .07), (-.48, .80, .20), (-.12, .92, .24), (.04, .80, .14)]
    tube("strap", strap, 0.008, lea2, flat=0.075, res=2)


# ---------------------------------------------------------------- stage
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    R.seed(7)


def aim(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def camera(loc, target, lens=85, fstop=1.2, focus=None):
    c = bpy.data.cameras.new("cam")
    c.lens = lens
    o = bpy.data.objects.new("cam", c)
    o.location = loc
    bpy.context.collection.objects.link(o)
    aim(o, target)
    c.dof.use_dof = True
    c.dof.focus_distance = (Vector(focus or target) - o.location).length
    c.dof.aperture_fstop = fstop
    bpy.context.scene.camera = o
    return o


def cyc(color):
    """Seamless sweep: floor curving up into a wall."""
    prof = [(-30, 0)] + [(4 + 3 * math.sin(a), 3 - 3 * math.cos(a)) for a in [i * math.pi / 2 / 14 for i in range(15)]] + [(7, 22)]
    verts = [(x, y, z) for x in (-26, 26) for y, z in prof]
    n = len(prof)
    mesh("cyc", verts, [(i, n + i, n + i + 1, i + 1) for i in range(n - 1)], plaster(color))


def sun(azim, elev, energy, color, soft=1.2):
    l = bpy.data.lights.new("sun", "SUN")
    l.energy, l.color, l.angle = energy, color, math.radians(soft)
    o = bpy.data.objects.new("sun", l)
    bpy.context.collection.objects.link(o)
    place_sun(o, azim, elev)
    return o


def sun_dir(azim, elev):
    a, e = math.radians(azim), math.radians(elev)
    return Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)))


def place_sun(o, azim, elev):
    o.location = sun_dir(azim, elev) * 20
    aim(o, (0, 0, 0))


def window(azim, elev, target=(0, 0, 0.6), dist=9, pane=(1.7, 2.3), grid=(2, 2), bar=0.16, shift=(0, 0)):
    """A paned window between sun and subject: it throws the soft grid shadow in every picture."""
    m = mat("shade", "#1c1c1a", 1)
    pw, ph = pane
    W, H = grid[0] * pw, grid[1] * ph
    parent = bpy.data.objects.new("window", None)
    bpy.context.collection.objects.link(parent)
    big = 14
    parts = [((W + 2 * big, big, .05), (0, H / 2 + big / 2)), ((W + 2 * big, big, .05), (0, -H / 2 - big / 2)), ((big, H, .05), (-W / 2 - big / 2, 0)), ((big, H, .05), (W / 2 + big / 2, 0))]
    parts += [((bar, H, .05), (-W / 2 + pw * i, 0)) for i in range(1, grid[0])]
    parts += [((W, bar, .05), (0, -H / 2 + ph * i)) for i in range(1, grid[1])]
    for s, (x, y) in parts:
        o = box("win", s, m, 0, loc=(x + shift[0], y + shift[1], 0))
        o.parent = parent
        o.visible_camera = False
        o.visible_diffuse = False
        o.visible_glossy = False
        o.visible_transmission = False
    parent.location = Vector(target) + sun_dir(azim, elev) * dist
    aim(parent, target)
    return parent


def softbox(loc, target, size, energy, color=(1, 1, 1)):
    l = bpy.data.lights.new("area", "AREA")
    l.energy, l.color, l.size = energy, color, size
    o = bpy.data.objects.new("area", l)
    o.location = loc
    bpy.context.collection.objects.link(o)
    aim(o, target)
    return o


def world(color, strength):
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = srgb(color)
    bg.inputs[1].default_value = strength
    return bg


def setup_render(w, h, samples):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples
    s.cycles.adaptive_threshold = 0.1
    s.cycles.adaptive_min_samples = 8
    s.cycles.use_denoising = True
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.max_bounces = 10
    s.cycles.transmission_bounces = 10
    s.cycles.sample_clamp_indirect = 6
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.resolution_percentage = 100
    s.render.use_persistent_data = True
    s.render.image_settings.file_format = "PNG"
    s.view_settings.view_transform = "AgX"
    try:
        s.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        s.view_settings.look = "Medium High Contrast"
    s.view_settings.exposure = 0.55


# slug: builder, backdrop, subject rotation, [hero cam, target, lens], [detail cam, target, lens]
STILLS = {
    "halden-linen-throw": (throw, "#dcd3c3", -24, [(0, -11, 5.0), (0, 0, 0.45), 78], [(-3.4, -5.4, 2.6), (-0.75, -0.55, 0.55), 95]),
    "orrin-ceramic-mug": (mug, "#b9a78d", -28, [(0, -8.2, 2.6), (0.06, 0, 0.50), 118], [(1.8, -4.0, 2.8), (0.15, 0, 0.66), 110]),
    "sill-ceramic-vase": (lambda: (vase(), branch()), "#d9d2c4", 0, [(0, -13.5, 3.2), (0.1, 0, 2.15), 78], [(-2.6, -5.6, 2.9), (0, 0, 1.45), 92]),
    "tarn-oak-desk-tray": (tray_styled, "#a9ab98", -26, [(0, -10.2, 5.6), (0, 0, 0.12), 82], [(2.9, -4.2, 2.3), (0.75, -0.1, 0.15), 92]),
    "pebble-notebook": (notebook, "#cdbfa8", 24, [(0, -7.4, 6.2), (0, -0.05, 0.1), 98], [(-2.6, -4.0, 1.7), (-0.15, -0.65, 0.14), 92]),
    "stave-brass-pen": (pen_on_block, "#7d866c", 0, [(0, -7.4, 2.6), (0.1, 0, 0.45), 100], [(-2.2, -3.6, 1.6), (-0.35, -0.1, 0.45), 110]),
    "low-light-candle": (candle, "#8c7d68", 0, [(0, -8.0, 2.7), (0, 0, 0.58), 118], [(1.1, -3.8, 3.2), (0, 0, 0.75), 100]),
    "cinder-incense-dish": (incense, "#c9c2b2", -8, [(0, -10.5, 3.6), (-0.05, 0, 0.95), 92], [(-2.0, -4.0, 2.4), (-0.05, 0, 0.2), 90]),
    "rest-linen-eye-pillow": (pillow, "#e2dacb", 28, [(0, -8.6, 4.8), (0, 0, 0.18), 92], [(2.2, -3.7, 2.0), (0.55, -0.05, 0.25), 95]),
    "clearwater-glass-bottle": (bottle, "#b8bcab", 0, [(0, -10.5, 2.5), (0, 0, 1.22), 98], [(1.6, -4.6, 3.4), (0, 0, 1.95), 100]),
    "passage-travel-organizer": (organizer, "#cfc0a6", -26, [(0, -9.6, 5.6), (0, 0, 0.2), 88], [(2.0, -4.6, 2.5), (0.35, -0.6, 0.3), 88]),
    "waypoint-luggage-tag": (luggage_tag, "#8f957f", 18, [(0, -6.0, 7.2), (-0.12, 0.28, 0.05), 92], [(1.6, -2.6, 2.9), (0.05, 0.25, 0.08), 88]),
}


def still(slug, view, out, draft):
    fn, bg, rot, hero, detail = STILLS[slug]
    path = os.path.join(out, f"{slug}{'' if view == 'hero' else '-detail'}.png")
    if os.path.exists(path):
        return
    reset()
    cyc(bg)
    group(fn, rot=rot)
    (loc, tgt, lens) = hero if view == "hero" else detail
    camera(loc, tgt, lens, fstop=1.4 if view == "hero" else 0.8)
    dark = slug == "low-light-candle"
    az, el = 207, 36
    window(az, el, target=(tgt[0], tgt[1], 0.5), pane=(1.9, 2.4), shift=(0.35, 0.2))
    sun(az, el, 3.0 if dark else 4.6, (1.0, 0.86, 0.70) if not dark else (1, .8, .62), soft=1.0)
    softbox((5.5, -4, 6), (0, 0, 0.5), 6, 70 if dark else 170, (0.90, 0.95, 1.0))
    if slug == "clearwater-glass-bottle":
        softbox((2.5, 4.2, 4), (0, 0, 1.2), 3, 120)
    world("#e9e6df", 0.16 if dark else 0.42)
    W, H = (400, 500) if draft else (760, 950)
    setup_render(W, H, 24 if draft else 14)
    path = os.path.join(out, f"{slug}{'' if view == 'hero' else '-detail'}.png")
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("DONE", path, flush=True)


def lerp_keys(keys, t):
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            f = (t - t0) / (t1 - t0)
            f = f * f * (3 - 2 * f)
            return [x + (y - x) * f for x, y in zip(a, b)]
    return keys[-1][1]


def day(out, frames, draft, portrait, start, step):
    """One table, one day. The camera never moves: only the sun does, then the candle takes over."""
    reset()
    wall = plaster("#d9d0bf")
    mesh("wall", [(-30, 3.0, -12), (30, 3.0, -12), (30, 3.0, 24), (-30, 3.0, 24)], [(0, 1, 2, 3)], wall)
    top = wood("#b8946c", "#8a6a48", along="X", scale=0.5, rough=0.6)
    box("table", (30, 17, 0.5), top, 0.05, loc=(0, -5.5, -0.25))
    group(throw, (-3.9, 0.55, 0), -12, 0.95)
    group(notebook, (-3.75, 0.45, 0.86), 14, 0.95).rotation_euler.y = 0.0
    group(lambda: (vase(), branch(4.3)), (0.15, 0.95, 0), 0, 1.0)
    group(mug, (-1.35, -0.55, 0), 215, 1.0)
    group(candle, (1.75, -0.35, 0), 0, 0.95)
    group(bottle, (3.15, 0.95, 0), 0, 0.98)
    group(tray, (4.75, -0.15, 0), -9, 0.85)
    group(pen, (4.45, -0.1, 0.15), 6, 1.0)
    flame = bpy.data.objects["flamelight"].data
    fm = bpy.data.materials["flame"].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"]
    flame_ob = next(o for o in bpy.data.objects if o.name.startswith("flame") and o.type == "MESH")
    if portrait:
        camera((0.25, -15.5, 3.4), (0.25, 0, 3.5), 56, 2.2, focus=(0.2, 0, 0.8))
    else:
        camera((-0.45, -15.5, 3.0), (-0.45, 0, 1.75), 50, 2.2, focus=(0.2, 0, 0.8))
    s = sun(170, 20, 4, (1, 1, 1), 1.0)
    win = window(170, 20, dist=10, pane=(2.6, 2.9), grid=(3, 2), bar=0.2)
    fill = softbox((-7, -8, 8), (0, 0, 1), 9, 200, (0.92, 0.96, 1.0))
    bg = world("#e9e6df", 0.3)
    #        azim  elev energy  r     g     b    fill  world  wr    wg    wb   flame expo
    keys = [
        (0.00, [190, 15, 3.8, 1.00, 0.78, 0.58, 210, 0.42, .90, .90, .93, 0.0, 0.50]),
        (0.25, [224, 33, 4.6, 1.00, 0.89, 0.76, 190, 0.36, .92, .92, .92, 0.0, 0.25]),
        (0.50, [270, 50, 4.8, 1.00, 0.95, 0.88, 220, 0.42, .95, .95, .93, 0.0, 0.20]),
        (0.72, [322, 24, 4.6, 1.00, 0.70, 0.42, 130, 0.26, .95, .86, .78, 0.0, 0.30]),
        (0.86, [342, 8, 1.7, 1.00, 0.45, 0.24, 42, 0.12, .55, .58, .78, 0.7, 0.45]),
        (1.00, [350, 3, 0.0, 1.00, 0.40, 0.20, 30, 0.10, .40, .47, .70, 1.0, 0.85]),
    ]
    W, H = (660, 880) if portrait else (1280, 720)
    if draft:
        W, H = W // 3, H // 3
    setup_render(W, H, 10)
    for i in range(start, frames, step):
        if os.path.exists(os.path.join(out, f"{'p' if portrait else 'l'}-{i:02d}.png")):
            continue
        t = i / (frames - 1)
        az, el, e, r, g, b, f, ws, wr, wg, wb, fl, ex = lerp_keys(keys, t)
        place_sun(s, az, el)
        win.location = Vector((0.3, 0.4, 1.0)) + sun_dir(az, el) * 10
        aim(win, (0.3, 0.4, 1.0))
        s.data.energy, s.data.color = e, (r, g, b)
        fill.data.energy = f
        bg.inputs[0].default_value = (wr, wg, wb, 1)
        bg.inputs[1].default_value = ws
        flame.energy = 34 * fl
        fm.default_value = 7 * fl
        flame_ob.hide_render = fl < 0.05
        bpy.context.scene.view_settings.exposure = ex
        path = os.path.join(out, f"{'p' if portrait else 'l'}-{i:02d}.png")
        bpy.context.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        print("DONE", path, flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["stills", "day"])
    ap.add_argument("out")
    ap.add_argument("--only", default="")
    ap.add_argument("--view", default="hero,detail")
    ap.add_argument("--frames", type=int, default=14)
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--step", type=int, default=1)
    ap.add_argument("--portrait", action="store_true")
    ap.add_argument("--draft", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if a.mode == "day":
        day(a.out, a.frames, a.draft, a.portrait, a.start, a.step)
    else:
        for slug in (a.only.split(",") if a.only else STILLS):
            for v in a.view.split(","):
                still(slug, v, a.out, a.draft)
    sys.stdout.flush()
