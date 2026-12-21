"""The Circles logo as a lit 3D object, for the emails. Run: Blender -b -P design/email/logo.py -- <direction> <out> <frames> <size>
Geometry is the Orbit from components/brand.tsx: radius 33, band 10, a 34 degree gap at -45, a point of 6.2.

Directions:
  turn    a full turn about the upright axis, like a coin
  tumble  a full turn about the level axis, front over back
  axis    a half turn about the diagonal through the blue point, which never leaves its place. The logo is
          symmetrical about that line, so its back equals its front and half a turn is a complete loop.
"""
import bpy, math, sys
from mathutils import Matrix, Vector

direction, out, frames, size = sys.argv[sys.argv.index("--") + 1:][:4]
frames, size = int(frames), int(size)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def material(name, color, rough, coat=0.0, glow=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"].inputs
    p["Base Color"].default_value = (*color, 1); p["Roughness"].default_value = rough
    p["Coat Weight"].default_value = coat; p["Coat Roughness"].default_value = 0.12
    p["Emission Color"].default_value = (*color, 1); p["Emission Strength"].default_value = glow
    return m
linear = lambda h: tuple((c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))

# The band: a rounded rectangle swept along 326 degrees, x right, z up, facing -y.
R, HALF, DEPTH, ROUND = 3.3, .5, .36, .2
profile = []
for cx, cy, a0 in ((HALF - ROUND, DEPTH - ROUND, 0), (-HALF + ROUND, DEPTH - ROUND, 90), (-HALF + ROUND, -DEPTH + ROUND, 180), (HALF - ROUND, -DEPTH + ROUND, 270)):
    for k in range(9):
        a = math.radians(a0 + k * 11.25); profile.append((cx + ROUND * math.cos(a), cy + ROUND * math.sin(a)))
verts, faces, n, steps = [], [], len(profile), 360
start, sweep = math.radians(45 + 17), math.radians(326)
for i in range(steps + 1):
    a = start + sweep * i / steps
    verts += [((R + r) * math.cos(a), d, (R + r) * math.sin(a)) for r, d in profile]
for i in range(steps):
    for j in range(n):
        faces.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
faces += [tuple(reversed(range(n))), tuple(steps * n + j for j in range(n))]
mesh = bpy.data.meshes.new("ring"); mesh.from_pydata(verts, [], faces); mesh.validate()
ring = bpy.data.objects.new("ring", mesh); scene.collection.objects.link(ring)
bpy.context.view_layer.objects.active = ring; ring.select_set(True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")
bevel = ring.modifiers.new("edge", "BEVEL"); bevel.width = .05; bevel.segments = 4; bevel.limit_method = "ANGLE"; bevel.angle_limit = math.radians(50)
bpy.ops.object.shade_smooth(); mesh.use_auto_smooth = True; mesh.auto_smooth_angle = math.radians(50)
ring.data.materials.append(material("porcelain", (.86, .86, .87), .34, .35))
bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=.62, location=(R * math.cos(math.pi / 4), 0, R * math.sin(math.pi / 4)))
point = bpy.context.object; bpy.ops.object.shade_smooth(); point.data.materials.append(material("point", linear("6e98fb"), .28, .5, .2))
pivot = bpy.data.objects.new("pivot", None); scene.collection.objects.link(pivot)
ring.parent = point.parent = pivot

# A studio: a broad soft key in front, a strip to each side for the edges, a dim cool room.
def light(name, at, w, h, power, color=(1, 1, 1)):
    l = bpy.data.lights.new(name, "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y, l.energy, l.color = w, h, power, color
    o = bpy.data.objects.new(name, l); o.location = at; o.rotation_euler = (Vector((0, 0, 0)) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); scene.collection.objects.link(o)
light("key", (-2.5, -14, 5.5), 8, 8, 2300)
light("fill", (7, -14, -3), 8, 8, 260)
light("left", (-12, 1, 2), 2.5, 12, 420)
light("right", (12, 3, 3), 2.5, 12, 480, (.62, .82, 1))
light("top", (0, 5, 12), 10, 2.5, 420)
world = bpy.data.worlds.new("room"); world.use_nodes = True; scene.world = world
world.node_tree.nodes["Background"].inputs[0].default_value = (.02, .024, .036, 1); world.node_tree.nodes["Background"].inputs[1].default_value = 1

cam = bpy.data.cameras.new("cam"); eye = bpy.data.objects.new("cam", cam); eye.location = (0, -30, 0); eye.rotation_euler = (math.pi / 2, 0, 0)
cam.sensor_width = 36; cam.lens = 36 * 30 / 9.2; scene.collection.objects.link(eye); scene.camera = eye
axis, total = {"turn": (Vector((0, 0, 1)), 2 * math.pi), "tumble": (Vector((1, 0, 0)), 2 * math.pi), "axis": (Vector((1, 0, 1)).normalized(), math.pi)}[direction]
scene.render.engine = "CYCLES"; scene.cycles.samples = 48; scene.cycles.use_denoising = True
prefs = bpy.context.preferences.addons["cycles"].preferences; prefs.compute_device_type = "METAL"; prefs.get_devices()
for d in prefs.devices: d.use = True
scene.cycles.device = "GPU"
scene.render.resolution_x = scene.render.resolution_y = size; scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"; scene.render.image_settings.color_mode = "RGBA"; scene.render.use_persistent_data = True
faces_front = 1 if direction == "axis" else 2
for f in range(frames):
    t = f / frames
    # It lingers each time the logo faces the reader, and never quite stops.
    turned = total * (t - .62 * math.sin(2 * math.pi * faces_front * t) / (2 * math.pi * faces_front))
    pivot.matrix_world = Matrix.Rotation(turned, 4, axis)
    scene.render.filepath = f"{out}/{f:03d}.png"; bpy.ops.render.render(write_still=True)
