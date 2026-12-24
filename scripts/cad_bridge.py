"""Parametric A1 parts in millimetres. One request on stdin, one JSON reply."""
import base64
import json
import math
from pathlib import Path
import re
import sys
import uuid
import zipfile

import numpy as np
import trimesh
from lxml import etree as xml

ROOT = Path.home() / "Documents" / "IRIS_3D_Projects"
KINDS = {"box", "organizer", "stand", "bracket", "adapter", "toolholder", "nameplate", "gear"}
LIMIT = 256
COLORS = ["#4CD9E8", "#F8F4EA", "#FF905C", "#6366F1"]


def number(value, low=0.4, high=LIMIT):
    if type(value) not in (int, float) or not low <= value <= high:
        raise ValueError(f"Valore fuori intervallo {low}–{high}")
    return float(value)


def integer(value, low, high):
    if type(value) is not int or not low <= value <= high:
        raise ValueError(f"Intero richiesto tra {low} e {high}")
    return value


def checked(mesh):
    if not mesh.is_volume or not np.isfinite(mesh.vertices).all():
        raise ValueError("Il solido non è chiuso o ha volume non valido")
    return mesh


def grid_mesh(axes, mask):
    """Emit only exterior quads of a conforming, non-uniform Cartesian grid."""
    vertices = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1).reshape(-1, 3)
    shape = tuple(len(a) for a in axes)
    faces = []
    for axis in range(3):
        delta = np.diff(mask.astype(np.int8), axis=axis, prepend=0, append=0)
        ijk = np.argwhere(delta)
        u, v = np.eye(3, dtype=int)[[(axis+1) % 3, (axis+2) % 3]]
        ids = np.stack([np.ravel_multi_index((ijk+d).T, shape) for d in (0, u, u+v, v)], axis=1)
        reverse = delta[tuple(ijk.T)] > 0
        ids[reverse] = ids[reverse, ::-1]
        faces.extend([ids[:, [0, 1, 2]], ids[:, [0, 2, 3]]])
    mesh = trimesh.Trimesh(vertices, np.vstack(faces), process=False)
    mesh.remove_unreferenced_vertices()
    return checked(mesh)


def lettering(text):
    from PIL import Image, ImageDraw, ImageFont
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 18 or not text.isprintable():
        raise ValueError("Targhetta da 1 a 18 caratteri")
    font = ImageFont.load_default_imagefont()
    image = Image.new("1", (6*len(text), 12))
    ImageDraw.Draw(image).text((0, 0), text, font=font, fill=1)
    if not image.getbbox():
        raise ValueError("Testo non stampabile")
    pixels = np.asarray(image.crop(image.getbbox())).T[:, ::-1].copy()
    # Resolve corner-only pixel contacts that would form non-manifold edges.
    while True:
        a, b, c, d = pixels[:-1, :-1], pixels[1:, :-1], pixels[:-1, 1:], pixels[1:, 1:]
        cross = (a == d) & (b == c) & (a != b)
        if not cross.any():
            break
        a[cross] = b[cross] = True
    return pixels


def rectangular(kind, x, y, z, t, a, slots):
    if kind == "nameplate":
        pixels = lettering(a.get("text", "IRIS"))
        w, h = pixels.shape
        step = min(x/(w+2), y/(h+2))
        if step < .4 or z < 1:
            raise ValueError("Aumenta la dimensione della targhetta per il testo")
        axes = [[0, *np.linspace((size-n*step)/2, (size+n*step)/2, n+1), size]
                for n, size in ((w, x), (h, y))]
        axes.append([0, z-min(1, z/3), z])
        labels = np.zeros((w+2, h+2, 2), dtype=int)
        labels[:, :, 0] = 1
        for i in range(w):
            labels[i+1, 1:-1, 1] = pixels[i] * (1 if slots == 1 else 2+i*(slots-1)//w)
    else:
        if min(x, y) <= 2*t or z <= t:
            raise ValueError("Parete troppo spessa per queste misure")
        cols = integer(a.get("columns", 3), 1, 12) if kind in ("organizer", "toolholder") else 1
        rows = integer(a.get("rows", 2), 1, 10) if kind in ("organizer", "toolholder") else 1

        def walls(size, count):
            gap = (size-(count+1)*t)/count
            if gap < .6:
                raise ValueError("Troppi scomparti per la larghezza scelta")
            return [v for i in range(count+1) for v in (i*(gap+t), i*(gap+t)+t)]

        axes = [walls(x, cols), walls(y, rows), [0, t, z]]
        if kind == "stand":
            axes[2].insert(2, t+(z-t)*.18)
        if kind == "toolholder":
            # Graduated rows leave short tools accessible at the front.
            axes[2] = [0, t, *np.linspace(t+(z-t)*.58, z, rows)] if rows > 1 else [0, t, z]
        labels = np.zeros(tuple(len(ax)-1 for ax in axes), dtype=int)
        labels[:, :, 0] = 1
        if kind in ("stand", "bracket"):
            labels[:, -1, 1:] = 1
            if kind == "stand":
                labels[:, 0, 1] = 1
        elif kind == "toolholder":
            for row in range(rows):
                labels[::2, 2*row:2*row+3, 1:row+2] = 1
                labels[:, 2*row:2*row+3:2, 1:row+2] = 1
        else:
            labels[::2, :, 1] = 1
            labels[:, ::2, 1] = 1
        # Horizontal colour changes keep each AMS part closed.
        top = axes[2]
        cuts = sorted(set(top + list(np.linspace(0, z, slots+1))))
        cuts = [n for i, n in enumerate(cuts) if not i or n-cuts[i-1] > 1e-6]
        mids = (np.array(cuts[:-1])+cuts[1:])/2
        labels = labels[:, :, np.searchsorted(top, mids)-1] * (1+(mids*slots/z).astype(int))
        axes[2] = cuts
    whole = grid_mesh(axes, labels > 0)
    parts = [(i, grid_mesh(axes, labels == i)) for i in range(1, slots+1) if (labels == i).any()]
    return whole, parts


def radial(kind, x, y, z, t, a, slots):
    if kind == "gear":
        teeth = integer(a.get("teeth", 20), 8, 80)
        module = x/(teeth+2)
        pitch = teeth*module/2
        base = pitch*math.cos(math.radians(20))
        root = pitch-1.25*module
        bore = number(a.get("bore", 6))/2
        if bore+.6 >= root or module < .65:
            raise ValueError("Foro troppo largo o modulo troppo piccolo")

        def inv(r):
            theta = math.acos(min(1, base/r))
            return math.tan(theta)-theta

        radii = np.linspace(max(base, root), x/2, 5)
        flank = [(math.pi/(2*teeth)+inv(pitch)-inv(r), r) for r in radii]
        outline = [(-math.pi/teeth, root), (-flank[0][0]-.0001, root)]
        outline += [(-angle, r) for angle, r in flank] + flank[::-1] + [(flank[0][0]+.0001, root)]
        polar = [(angle+i*math.tau/teeth, r) for i in range(teeth) for angle, r in outline]
        angles, outer = np.array(polar).T
        scale = max(np.ptp(np.cos(angles)*outer), np.ptp(np.sin(angles)*outer))
        outer *= x/scale
        def profile(h):
            return outer, bore
    else:
        if min(x, y) <= 2*t:
            raise ValueError("Diametro interno insufficiente")
        angles = np.arange(96)*math.tau/96
        def profile(h):
            radius = (x+(y-x)*h/z)/2
            return radius, radius-t

    unit = np.column_stack((np.cos(angles), np.sin(angles)))
    n = len(unit)

    def ring(lo, hi):
        layers = []
        for height in (lo, hi):
            for r in profile(height):
                layers.append(np.column_stack((unit*np.asarray(r).reshape(-1, 1), np.full(n, height))))
        faces = []
        for first, last in ((0, 2), (2, 3), (3, 1), (1, 0)):
            for i in range(n):
                j = (i+1) % n
                p, q, r, s = first*n+i, first*n+j, last*n+j, last*n+i
                faces.extend(((p, q, r), (p, r, s)))
        return checked(trimesh.Trimesh(np.vstack(layers), faces, process=False))

    return ring(0, z), [(i+1, ring(z*i/slots, z*(i+1)/slots)) for i in range(slots)]


def plate(size):
    return {"valid": bool(all(0 < v <= LIMIT+1e-6 for v in size)),
            "size": [round(float(v), 4) for v in size], "limit": [LIMIT]*3}


def palette(a):
    config = a.get("ams", {})
    if not isinstance(config, dict):
        raise ValueError("Configurazione AMS non valida")
    entries = config.get("slots", [{"slot": 1, "color": COLORS[0]}])
    if not isinstance(entries, list) or not 1 <= len(entries) <= 4:
        raise ValueError("Seleziona da 1 a 4 slot AMS Lite")
    material = a.get("material", "PLA")
    if material not in ("PLA", "PETG", "TPU"):
        raise ValueError("Profilo filamento non valido")
    slots = []
    for item in entries:
        i = integer(item["slot"], 1, 4)
        color = item.get("color", COLORS[i-1])
        if i in [s["slot"] for s in slots] or not re.fullmatch("#[0-9a-fA-F]{6}", color):
            raise ValueError("Slot duplicato o colore non valido")
        slots.append(dict(slot=i, color=color.upper()))
    return material, slots


def save_3mf(file, name, parts, slots, material):
    core = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
    ns = {None: core, "BambuStudio": "http://schemas.bambulab.com/package/2021"}
    model = xml.Element("model", unit="millimeter", nsmap=ns)
    sub = xml.SubElement
    sub(model, "metadata", name="Application").text = "BambuStudio-02.00.00.00"
    sub(model, "metadata", name="BambuStudio:3mfVersion").text = "1"
    sub(model, "metadata", name="Designer").text = "IRIS"
    resources = sub(model, "resources")
    colors = COLORS[:max(s["slot"] for s in slots)]
    for s in slots:
        colors[s["slot"]-1] = s["color"]
    materials = sub(resources, "basematerials", id="10")
    for i, color in enumerate(colors, 1):
        sub(materials, "base", name=f"{material} {i}", displaycolor=color)
    config = xml.Element("config")
    obj = sub(config, "object", id="9")

    def meta(parent, k, v):
        sub(parent, "metadata", key=k, value=str(v))

    meta(obj, "name", name)
    meta(obj, "extruder", slots[0]["slot"])
    for index, mesh in parts:
        slot = slots[index-1]["slot"]
        part = sub(obj, "part", id=str(index), subtype="normal_part")
        meta(part, "name", f"{name} · AMS {slot}")
        meta(part, "extruder", slot)
        meta(part, "matrix", "1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1")
        item = sub(resources, "object", id=str(index), type="model", pid="10", pindex=str(slot-1))
        shape = sub(item, "mesh")
        verts, faces = sub(shape, "vertices"), sub(shape, "triangles")
        for x, y, z in mesh.vertices:
            sub(verts, "vertex", x=f"{x:.8f}", y=f"{y:.8f}", z=f"{z:.8f}")
        for i, j, k in mesh.faces:
            sub(faces, "triangle", v1=str(i), v2=str(j), v3=str(k))
    assembly = sub(resources, "object", id="9", type="model", name=name)
    components = sub(assembly, "components")
    for index, _ in parts:
        sub(components, "component", objectid=str(index))
    sub(sub(model, "build"), "item", objectid="9", transform="1 0 0 0 1 0 0 0 1 128 128 0", printable="1")
    bed = sub(config, "plate")
    meta(bed, "plater_id", 1)
    meta(bed, "plater_name", name)
    instance = sub(bed, "model_instance")
    meta(instance, "object_id", 9)
    meta(instance, "instance_id", 0)
    meta(instance, "identify_id", 1)
    project = dict(printer_model="Bambu Lab A1", printer_settings_id="Bambu Lab A1 0.4 nozzle",
                   nozzle_diameter=["0.4"], printable_height="256",
                   printable_area=["0x0", "256x0", "256x256", "0x256"],
                   print_settings_id="0.20mm Standard @BBL A1", filament_colour=colors,
                   filament_type=[material]*len(colors),
                   filament_settings_id=[f"Generic {material} @BBL A1"]*len(colors))
    with zipfile.ZipFile(file, "x", compression=zipfile.ZIP_DEFLATED) as package:
        package.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                         '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                         '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>'
                         '<Default Extension="config" ContentType="application/octet-stream"/></Types>')
        package.writestr("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                         '<Relationship Id="rel0" Target="/3D/3dmodel.model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        for filename, tree in (("3D/3dmodel.model", model), ("Metadata/model_settings.config", config)):
            package.writestr(filename, xml.tostring(tree, encoding="UTF-8", xml_declaration=True))
        package.writestr("Metadata/project_settings.config", json.dumps(project))


def generate(a, folder=ROOT):
    kind = a["kind"]
    if kind not in KINDS:
        raise ValueError("Tipo di modello sconosciuto")
    material, slots = palette(a)
    defaults = {"nameplate": (110, 34, 4), "gear": (56, 56, 9), "adapter": (42, 30, 50),
                "stand": (80, 45, 95), "toolholder": (105, 64, 90)}.get(kind, (100, 70, 32))
    x, y, z = (number(a.get(key, default)) for key, default in zip(("x", "y", "z"), defaults))
    wall = number(a.get("wall", 2))
    builder = radial if kind in ("gear", "adapter") else rectangular
    mesh, parts = builder(kind, x, y, z, wall, a, len(slots))
    result = plate(mesh.extents)
    if not result["valid"]:
        raise ValueError("Ingombro superiore al volume A1 256 × 256 × 256 mm")
    shift = -mesh.bounds.mean(axis=0)
    shift[2] = -mesh.bounds[0, 2]
    mesh.apply_translation(shift)
    for _, part in parts:
        part.apply_translation(shift)
    if not np.isclose(sum(p.volume for _, p in parts), mesh.volume, rtol=1e-6):
        raise ValueError("Volume delle parti incoerente")
    result.update(kind=kind, material=material, slots=slots, volume=round(mesh.volume/1000, 3))
    if kind == 'nameplate' and len(parts) != len(slots):
        raise ValueError('Testo troppo corto per il numero di colori selezionati')
    if a.get("preview"):
        result["preview"] = [dict(slot=slots[i-1]["slot"], color=slots[i-1]["color"],
            vertices=base64.b64encode(p.vertices.astype("<f4").tobytes()).decode(),
            indices=base64.b64encode(p.faces.astype("<u2").tobytes()).decode()) for i, p in parts]
    if a.get("previewOnly"):
        return result
    folder.mkdir(parents=True, exist_ok=True)
    name = kind+"-"+uuid.uuid4().hex[:12]
    stl, project = folder/(name+".stl"), folder/(name+".3mf")
    with stl.open("xb") as f:
        f.write(mesh.export(file_type="stl"))
    try:
        save_3mf(project, name, parts, slots, material)
    except Exception:
        stl.unlink(missing_ok=True)
        project.unlink(missing_ok=True)
        raise
    result.update(stl=str(stl), project=str(project))
    return result


def run(request):
    args = request["args"]
    if request["tool"] == "cad_generate_model":
        return generate(args)
    if request["tool"] != "cad_validate_build_plate":
        raise ValueError("Operazione CAD sconosciuta")
    if args.get("path"):
        path = Path(args["path"]).resolve()
        if path.parent != ROOT.resolve() or path.suffix.lower() not in (".stl", ".3mf"):
            raise ValueError("File di progetto non valido")
        mesh = trimesh.load_mesh(path)
        result = plate(mesh.extents)
        result["watertight"] = bool(mesh.is_watertight)
        result["valid"] &= bool(mesh.is_volume)
        return result
    return plate([number(args[k], 0, 100000) for k in ("x", "y", "z")])


if __name__ == "__main__":
    import contextlib
    requests = sys.stdin.buffer if "--worker" in sys.argv else [sys.stdin.buffer.read()]
    for line in requests:
        try:
            with contextlib.redirect_stdout(sys.stderr):
                result = run(json.loads(line))
            print(json.dumps({"result": result}, allow_nan=False), flush=True)
        except Exception as exc:
            print(json.dumps({"error": str(exc) or type(exc).__name__}), flush=True)
