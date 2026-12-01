"""Build web-app/assets/body.glb: the simulated adult male in the LYRA hardware viewer.

Source: MakeHuman base mesh and targets (CC0), through the MPFB 2.0.18 Blender extension
(GPL code, CC0 data). Not a scan of a real person.
Sizing: ANSUR II male means (US Army 2012 anthropometric survey, public domain, n = 4082).

Run headless with a Blender profile that has MPFB installed. An isolated profile keeps your own
Blender settings untouched:
  export BLENDER_USER_RESOURCES=/tmp/lyra-blender
  blender -b -c extension install-file -r user_default --enable add-on-mpfb-v2.0.18.zip
  blender -b --python web-app/tools/build_body.py -- web-app/assets/body.glb

Output: one mesh in mm, in the viewer's pod frame: x = up, y = out of the skin of the left
deltoid, z = posterior. The skin under the pod centre sits at (0, -2.2, 0). Landmarks and
measurements ride along as glTF extras ("lyra", JSON).
"""
import json
import math
import sys

import addon_utils
import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.user_default.mpfb.services.targetservice import TargetService  # noqa: E402

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "body.glb"
ANSUR = {"stature": 1756.2, "biacromial": 415.7, "acromion_radiale": 335.2, "radiale_stylion": 267.9}  # mm, male means
MACRO = {"gender": 1.0, "age": 0.54, "muscle": 1.0, "weight": 0.25, "proportions": 1.0}  # age 0.54 is about 30 years; athletic, lean
DETAIL = {  # local muscle definition on top of the macros
    "l-upperarm-shoulder-muscle-incr": 0.5, "r-upperarm-shoulder-muscle-incr": 0.5,  # deltoids
    "torso-muscle-pectoral-incr": 0.5, "torso-muscle-dorsi-incr": 0.3, "stomach-tone-incr": 0.7,
}
ACROMION_LATERAL = 0.025  # m: acromion tip lateral to the shoulder joint centre (anatomy estimate)
POD_BELOW_ACROMION = 0.095  # m: pod centre on the lateral deltoid
ABDUCT, ELBOW_FLEX = 7.0, 15.0  # degrees: relaxed arms clear the chest; elbows slightly bent
SKIN_UNDER_POD = -2.2  # mm, EST.skin in index.html
MAX_TRIS = 30000

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
macro = TargetService.get_default_macro_info_dict()
macro.update(MACRO)
body = HumanService.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True,
                                 feet_on_ground=True, scale=0.1, macro_detail_dict=macro)


def members(name, wmin=0.5):
    gi = body.vertex_groups[name].index
    return [v.index for v in body.data.vertices if any(g.group == gi and g.weight > wmin for g in v.groups)]


def coords():
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    me = ev.to_mesh()
    co = [body.matrix_world @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return co


G = {n: members(n) for n in ("body", "joint-l-shoulder", "joint-r-shoulder", "joint-l-elbow", "joint-l-hand",
                            "helper-l-eye", "helper-r-eye")}


def mean(co, name):
    return sum((co[i] for i in G[name]), Vector()) / len(G[name])


def acromion(co, side=1):
    """Vertex index at the top of the shoulder, ACROMION_LATERAL outside the shoulder joint centre (A-pose only)."""
    sh = mean(co, "joint-l-shoulder" if side > 0 else "joint-r-shoulder")
    x = sh.x + side * ACROMION_LATERAL
    near = [i for i in G["body"] if abs(co[i].x - x) < 0.006 and abs(co[i].y - sh.y) < 0.02]
    return max(near, key=lambda i: co[i].z)


AC = {side: acromion(coords(), side) for side in (1, -1)}  # chosen before local targets reshape the shoulder
for name, w in DETAIL.items():
    TargetService.load_target(body, TargetService.target_full_path(name), weight=w)


def measure(co):
    """ANSUR-style lengths in mm. Radiale and stylion are taken at the elbow and wrist joint centres."""
    zs = [co[i].z for i in G["body"]]
    sh, el, wr = mean(co, "joint-l-shoulder"), mean(co, "joint-l-elbow"), mean(co, "joint-l-hand")
    ac_l, ac_r = co[AC[1]], co[AC[-1]]
    return {"stature": (max(zs) - min(zs)) * 1000, "biacromial": (ac_l.x - ac_r.x) * 1000,
            "acromion_radiale": (ac_l - el).dot((sh - el).normalized()) * 1000,
            "radiale_stylion": (el - wr).length * 1000}


# Limb and shoulder targets: solve each weight linearly, in the units the final uniform scale will give.
TARGETS = {"biacromial": ("measure-shoulder-dist", "torso-scale-horiz"), "acromion_radiale": ("measure-upperarm-length",),
           "radiale_stylion": ("measure-lowerarm-length",)}  # later stems only if the earlier one saturates
m0 = measure(coords())
scale = ANSUR["stature"] / m0["stature"]
for key, stems in TARGETS.items():
    want = ANSUR[key] / scale
    for stem in stems:
        now = measure(coords())[key]
        if abs(now - want) < 0.5:
            break
        sk = TargetService.load_target(body, TargetService.target_full_path(f"{stem}-{'incr' if want > now else 'decr'}"), weight=1.0)
        d = measure(coords())[key] - now
        sk.value = min((want - now) / d, 1.0) if d * (want - now) > 0 else 0.0
m1 = measure(coords())
scale = ANSUR["stature"] / m1["stature"]
TargetService.bake_targets(body)
body.data.transform(Matrix.Scale(scale, 4))
body.data.update()
co = coords()
sized = measure(co)
print("LYRA sized (mm):", {k: round(v, 1) for k, v in sized.items()}, "ANSUR:", ANSUR)

# Pose: arms down from MakeHuman's A-pose, elbows slightly bent.
rig = HumanService.add_builtin_rig(body, "game_engine")
bpy.context.view_layer.update()


def aim(name, d):
    pb = rig.pose.bones[name]
    bpy.context.view_layer.update()
    head = rig.matrix_world @ pb.head
    q = (rig.matrix_world @ pb.tail - head).normalized().rotation_difference(d.normalized())
    pb.matrix = Matrix.Translation(pb.head) @ q.to_matrix().to_4x4() @ Matrix.Translation(-pb.head) @ pb.matrix
    bpy.context.view_layer.update()


for side, s in (("l", 1), ("r", -1)):
    a, f = math.radians(ABDUCT), math.radians(ELBOW_FLEX)
    up_dir = Vector((s * math.sin(a), 0, -math.cos(a)))
    aim(f"upperarm_{side}", up_dir)
    aim(f"lowerarm_{side}", Matrix.Rotation(-f, 3, "X") @ up_dir)  # forearm swings forward (-y)
for mod in list(body.modifiers):
    if mod.type == "ARMATURE":
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier=mod.name)
co = coords()

# Landmarks on the posed body (m).
sh, el = mean(co, "joint-l-shoulder"), mean(co, "joint-l-elbow")
ac = co[AC[1]]
head_top = max((co[i] for i in G["body"]), key=lambda p: p.z)
eyes = []
for n in ("helper-l-eye", "helper-r-eye"):
    c = mean(co, n)
    eyes.append((c, sum((co[i] - c).length for i in G[n]) / len(G[n])))
mid = sorted((co[i] for i in G["body"] if abs(co[i].x) < 0.004 and 0.5 < co[i].z / head_top.z < 0.66 and co[i].y < 0),
             key=lambda p: p.z)
navel = max(mid[1:-1], key=lambda p: p.y - (mid[mid.index(p) - 1].y + mid[mid.index(p) + 1].y) / 2)  # deepest dimple
belt_z = navel.z - 0.05

# Mid-upper-arm girth (halfway acromion to elbow), around the arm only (convex hull ~ tape measure).
site_z = ac.z - POD_BELOW_ACROMION
mid_z = (ac.z + el.z) / 2
arm_vs = set(members("upperarm_l", 0.5))
pts = []
for e in body.data.edges:
    i, j = e.vertices
    if i in arm_vs and j in arm_vs and (co[i].z - mid_z) * (co[j].z - mid_z) < 0:
        t = (mid_z - co[i].z) / (co[j].z - co[i].z)
        p = co[i].lerp(co[j], t)
        pts.append((p.x, p.y))


def hull_perimeter(p):
    p = sorted(set(p))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for q in p:
        while len(lo) > 1 and cross(lo[-2], lo[-1], q) <= 0:
            lo.pop()
        lo.append(q)
    for q in reversed(p):
        while len(hi) > 1 and cross(hi[-2], hi[-1], q) <= 0:
            hi.pop()
        hi.append(q)
    h = lo[:-1] + hi[:-1]
    return sum(math.dist(h[k], h[k - 1]) for k in range(len(h)))


girth = hull_perimeter(pts) * 1000

# Keep the body surface from head to just below the belt line; drop helpers, joints, hands and legs.
keep = set(G["body"])
bmo = bmesh.new()
bmo.from_mesh(body.data)
bmo.verts.ensure_lookup_table()
bmesh.ops.delete(bmo, geom=[v for v in bmo.verts if v.index not in keep or co[v.index].z < belt_z - 0.03], context="VERTS")
bmo.to_mesh(body.data)
bmo.free()
bpy.data.objects.remove(rig)
body.vertex_groups.clear()
body.modifiers.clear()
for p in body.data.polygons:
    p.use_smooth = True

# Smoother silhouette, then back under the triangle budget.
sub = body.modifiers.new("sub", "SUBSURF")
sub.levels = 1
bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_apply(modifier="sub")
tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
if tris > MAX_TRIS:
    dec = body.modifiers.new("dec", "DECIMATE")
    dec.ratio = MAX_TRIS / tris
    bpy.ops.object.modifier_apply(modifier="dec")

# Ambient occlusion baked into a colour attribute: creases between muscles darken, so the definition reads.
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device, scene.cycles.samples = "CPU", 128
scene.world = scene.world or bpy.data.worlds.new("world")
scene.world.light_settings.distance = 0.06  # m: local creases only
body.data.materials.append(bpy.data.materials.new("bake"))
body.data.color_attributes.active_color = body.data.color_attributes.new("ao", "BYTE_COLOR", "POINT")
bpy.context.view_layer.objects.active = body
body.select_set(True)
bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
body.data.materials.clear()

# Pod frame: x = up, y = horizontal outward normal of the skin under the pod footprint, z = x cross y (posterior).
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
axis_pt = sh.lerp(el, (sh.z - site_z) / (sh.z - el.z))
normals = []
for dz in (-0.03, 0, 0.03):
    for ang in (-0.35, 0, 0.35):
        o = axis_pt + Vector((0, 0, dz))
        hit = bvh.ray_cast(o, Vector((math.cos(ang), math.sin(ang), 0)))
        if hit[0]:
            normals.append(hit[1])
n = sum(normals, Vector())
y_ax = Vector((n.x, n.y, 0)).normalized()
x_ax = Vector((0, 0, 1))
z_ax = x_ax.cross(y_ax)
site = bvh.ray_cast(axis_pt, y_ax)[0]
R = Matrix((x_ax, y_ax, z_ax))  # rows: world -> pod frame
tilt = math.degrees(math.asin(max(-1, min(1, n.normalized().z))))


def pod(p):
    q = R @ (p - site) * 1000
    return [round(q.x, 2), round(q.y + SKIN_UNDER_POD, 2), round(q.z, 2)]


to_pod = Matrix.Translation(Vector((0, SKIN_UNDER_POD, 0))) @ Matrix.Scale(1000, 4) @ R.to_4x4() @ Matrix.Translation(-site)
body.data.transform(to_pod)
body.data.update()
body.name = body.data.name = "body"

info = {
    "source": "MakeHuman base mesh and targets (CC0) via MPFB 2.0.18; ANSUR II male means",
    "macro": MACRO, "detail": DETAIL, "pose": {"abduct_deg": ABDUCT, "elbow_flex_deg": ELBOW_FLEX},
    "measured_mm": {k: round(v, 1) for k, v in sized.items()}, "ansur_mm": ANSUR,
    "mid_upper_arm_girth_mm": round(girth, 1), "skin_tilt_deg": round(tilt, 1),
    "landmarks": {"head_top": pod(head_top), "acromion": pod(ac), "shoulder": pod(sh), "elbow": pod(el),
                  "navel": pod(navel), "belt": pod(Vector((navel.x, navel.y, belt_z)))},
    "eyes": [{"c": pod(c), "r": round(r * 1000, 2)} for c, r in eyes],
    "forward": [round(v, 4) for v in R @ Vector((0, -1, 0))],
    "tris": sum(len(p.vertices) - 2 for p in body.data.polygons),
}
assert all(abs(sized[k] - ANSUR[k]) < 1.0 for k in ANSUR), sized  # sizing reached the survey means
assert info["tris"] <= MAX_TRIS and abs(tilt) < 10, (info["tris"], tilt)  # budget; skin under the pod near vertical
body["lyra"] = json.dumps(info)
print("LYRA info:", json.dumps(info))

bpy.ops.object.select_all(action="DESELECT")
body.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=False,
                          export_apply=True, export_extras=True, export_materials="NONE", export_texcoords=True,
                          export_normals=True, export_vertex_color="ACTIVE", export_active_vertex_color_when_no_material=True, export_animations=False, export_skins=False, export_morph=False)
print("LYRA wrote", OUT)
