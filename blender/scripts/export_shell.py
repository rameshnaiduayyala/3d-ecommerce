"""
Guarded Blender export for public/models/architecture/market-lane-shell.glb.
Disables Draco/Meshopt/KTX2 compression and verifies extensionsRequired after export
so unsupported runtime decoder extensions cannot be introduced.
"""
import json
import os
import struct
import bpy

ROOT = r"D:\Projects\3d-ecommerce"
OUT_PATH = os.path.join(ROOT, "public", "models", "architecture", "market-lane-shell.glb")
SUPPORTED_REQUIRED = {"KHR_texture_transform"}

EXPORT_COLS = [
    "RT_01_Static_Architecture",
    "RT_03_Interactive_Objects",
    "RT_04_Animated_Objects",
    "RT_05_Collision_Proxies",
    "RT_06_Navigation_Anchors",
]


def export_shell(filepath=OUT_PATH):
    bpy.ops.object.select_all(action="DESELECT")
    for cname in EXPORT_COLS:
        col = bpy.data.collections.get(cname)
        if not col:
            continue
        for obj in col.all_objects:
            obj.hide_set(False)
            obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
    )

    with open(filepath, "rb") as f:
        header = f.read(20)
        magic, _version, _length, json_len, chunk_type = struct.unpack("<4sIII4s", header)
        assert magic == b"glTF" and chunk_type == b"JSON", "Invalid GLB header after export"
        gltf = json.loads(f.read(json_len).decode("utf-8"))

    req = set(gltf.get("extensionsRequired", []))
    unsupported = req - SUPPORTED_REQUIRED
    if unsupported:
        raise RuntimeError(
            f"Exported GLB requires unsupported extensions {sorted(unsupported)}; "
            "disable compression or configure a runtime decoder."
        )
    print(f"Exported {filepath} cleanly. extensionsRequired={sorted(req)}")


if __name__ == "__main__":
    export_shell()
