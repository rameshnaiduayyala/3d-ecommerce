"""
Synchronize Market Lane Blender master scene with public/models/layout.json.
Creates RT_Runtime_Layout with linked duplicates of the 140 runtime fixtures,
stocks representative grocery shelves, validates clearances, and saves
blender/market-lane-reference.blend without modifying production GLBs.
"""
import json
import math
import os
import bpy
import mathutils

ROOT = r"D:\Projects\3d-ecommerce"
LAYOUT_PATH = os.path.join(ROOT, "public", "models", "layout.json")
PROD_MANIFEST_PATH = os.path.join(ROOT, "public", "models", "products", "product-asset-manifest.json")
OUT_BLEND = os.path.join(ROOT, "blender", "market-lane-reference.blend")

# Conversion matrix: Three.js Y-up (x, y, z) -> Blender Z-up (x, -z, y)
C_YUP_TO_ZUP = mathutils.Matrix((
    (1, 0,  0, 0),
    (0, 0, -1, 0),
    (0, 1,  0, 0),
    (0, 0,  0, 1),
))
C_INV = C_YUP_TO_ZUP.inverted()


def three_to_blender_pos(pos):
    x, y, z = pos
    return mathutils.Vector((x, -z, y))


def three_to_blender_euler(rot):
    rx, ry, rz = rot
    e_yup = mathutils.Euler((rx, ry, rz), 'XYZ').to_matrix().to_4x4()
    m_zup = C_YUP_TO_ZUP @ e_yup @ C_INV
    return m_zup.to_euler('XYZ')


def ensure_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if not col:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def clear_collection(col):
    for obj in list(col.all_objects):
        bpy.data.objects.remove(obj, do_unlink=True)


def run_sync():
    with open(LAYOUT_PATH, "r", encoding="utf-8") as f:
        layout = json.load(f)

    objects_data = layout.get("objects", [])
    scene = bpy.context.scene

    # Hide obsolete sparse template fixtures & collision/nav helpers from render
    for cname in ("RT_02_Reusable_Fixtures", "RT_05_Collision_Proxies", "RT_06_Navigation_Anchors"):
        c = bpy.data.collections.get(cname)
        if c:
            c.hide_render = True
            c.hide_viewport = True
            for o in c.all_objects:
                if o:
                    o.hide_render = True
                    o.hide_viewport = True

    rt_col = ensure_collection("RT_Runtime_Layout")
    clear_collection(rt_col)

    tpl_col = ensure_collection("RT_Fixture_Templates")
    clear_collection(tpl_col)
    tpl_col.hide_render = True
    tpl_col.hide_viewport = True

    # 1. Import each unique fixture GLB once into RT_Fixture_Templates
    unique_urls = sorted({item["assetUrl"] for item in objects_data})
    template_roots = {}

    for url in unique_urls:
        rel = url.lstrip("/").replace("/", os.sep)
        glb_path = os.path.join(ROOT, "public", rel)
        if not os.path.exists(glb_path):
            print("MISSING_FIXTURE_GLB:", glb_path)
            continue

        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=glb_path)
        imported = [o for o in bpy.data.objects if o not in before]

        # Parent under a template root empty
        root_name = "TPL_" + os.path.splitext(os.path.basename(glb_path))[0]
        root_empty = bpy.data.objects.new(root_name, None)
        tpl_col.objects.link(root_empty)

        for o in imported:
            for c in list(o.users_collection):
                c.objects.unlink(o)
            tpl_col.objects.link(o)
            if o.parent is None:
                o.parent = root_empty
            if o.name.startswith(("Slot_", "COL_", "Nav_")):
                o.hide_render = True
            o.hide_viewport = True

        template_roots[url] = (root_empty, imported)

    # 2. Instantiate all 140 fixtures using linked duplicates
    placed_count = 0
    overlaps = []
    bounds_list = []

    for item in objects_data:
        url = item["assetUrl"]
        if url not in template_roots:
            continue
        tpl_root, tpl_children = template_roots[url]

        inst_root = bpy.data.objects.new(item["objectId"], None)
        inst_root["departmentId"] = item["departmentId"]
        inst_root["assetUrl"] = url
        inst_root.location = three_to_blender_pos(item["position"])
        inst_root.rotation_euler = three_to_blender_euler(item["rotation"])
        inst_root.scale = tuple(item.get("scale", [1, 1, 1]))
        rt_col.objects.link(inst_root)

        # Clone hierarchy with shared mesh data
        clone_map = {tpl_root: inst_root}
        for src in tpl_children:
            dup = src.copy()
            # Mesh data is shared (linked duplicate)
            rt_col.objects.link(dup)
            dup.hide_viewport = False
            if dup.name.startswith(("Slot_", "COL_", "Nav_")):
                dup.hide_render = True
            else:
                dup.hide_render = False
            clone_map[src] = dup

        for src in tpl_children:
            dup = clone_map[src]
            dup.parent = clone_map.get(src.parent, inst_root)

        placed_count += 1

        # Track 2D footprint for overlap validation
        cb = item.get("collisionBounds", {})
        cx, _, cz = cb.get("center", item["position"])
        bw, _, bd = cb.get("size", [1.0, 1.0, 1.0])
        bounds_list.append((item["objectId"], cx, cz, bw, bd))

    # Check fixture-to-fixture overlaps (> 5cm penetration)
    for i in range(len(bounds_list)):
        id1, x1, z1, w1, d1 = bounds_list[i]
        for j in range(i + 1, len(bounds_list)):
            id2, x2, z2, w2, d2 = bounds_list[j]
            ox = (w1 + w2) * 0.5 - abs(x1 - x2)
            oz = (d1 + d2) * 0.5 - abs(z1 - z2)
            if ox > 0.05 and oz > 0.05:
                overlaps.append((id1, id2, round(ox, 3), round(oz, 3)))

    # 3. Stock representative center grocery aisle (GROCERY_L_* and GROCERY_R_*)
    stock_col = ensure_collection("RT_Reference_Stock")
    clear_collection(stock_col)
    grocery_prod_bases = [
        bpy.data.objects.get("Base_ProductBox"),
        bpy.data.objects.get("Base_GlassBottle"),
        bpy.data.objects.get("Base_RiceBag"),
        bpy.data.objects.get("Base_SnackPouch"),
    ]
    grocery_prod_bases = [b for b in grocery_prod_bases if b is not None]

    def get_root_name(obj):
        cur = obj
        while cur.parent:
            cur = cur.parent
        return cur.name

    stocked_items = 0
    if grocery_prod_bases:
        bpy.context.view_layer.update()
        # Shared shelf placement specification (mirrors scene/shelfPlacementSpec.js):
        # Product local -Y faces outward into the shopping aisle (+Z in Three.js).
        # Depth rows offset along +Y in Blender (-Z in Three.js), deeper into shelf.
        base_dims = {}
        for b in grocery_prod_bases:
            zs = [mathutils.Vector(c).z for c in b.bound_box]
            xs = [mathutils.Vector(c).x for c in b.bound_box]
            ys = [mathutils.Vector(c).y for c in b.bound_box]
            base_dims[b.name] = (
                max(xs) - min(xs),
                max(ys) - min(ys),
                -min(zs),
            )

        # Group slots by (rack_id, side, shelf_level) for coherent stocking
        shelf_groups = {}
        for o in rt_col.all_objects:
            if o.name.startswith("Slot_") and get_root_name(o).startswith(("GROCERY_L_", "GROCERY_R_")):
                rack_id = get_root_name(o)
                side = "B" if "Slot_Back_" in o.name else "F"
                key = (rack_id, side, round(o.matrix_world.translation.z * 8))
                shelf_groups.setdefault(key, []).append(o)

        for g_idx, (_, group_slots) in enumerate(sorted(shelf_groups.items())):
            base = grocery_prod_bases[g_idx % len(grocery_prod_bases)]
            tw, td, z_offset = base_dims[base.name]
            facing_step = max(tw + 0.025, 0.12)
            depth_step = max(td + 0.025, 0.12)
            facings = 2 if tw < 0.16 else 1
            depth_rows = 2 if td < 0.18 else 1

            for s in group_slots:
                wmat = s.matrix_world
                pos = wmat.to_translation()
                rot = wmat.to_euler('XYZ')
                rmat = rot.to_matrix()
                for f in range(facings):
                    x_off = (f - (facings - 1) * 0.5) * facing_step
                    for d in range(depth_rows):
                        y_off = d * depth_step
                        local_off = mathutils.Vector((x_off, y_off, z_offset))
                        dup = base.copy()
                        dup.location = pos + (rmat @ local_off)
                        dup.rotation_euler = rot
                        dup.hide_render = False
                        dup.hide_viewport = False
                        stock_col.objects.link(dup)
                        stocked_items += 1

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"SYNC_COMPLETE: placed={placed_count}/{len(objects_data)}, stocked={stocked_items}, overlaps={len(overlaps)}")
    if overlaps:
        print("OVERLAPS_SAMPLE:", overlaps[:10])


if __name__ == "__main__":
    run_sync()
