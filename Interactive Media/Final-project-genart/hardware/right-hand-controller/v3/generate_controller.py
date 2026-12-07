#!/usr/bin/env python3
"""V3: two flat-printing grip halves with internal cross-bolts and dowels.

Install requirements.txt, then run this file. No printer or user settings change.
Coordinates: X = width, Y = heel-to-top, Z = rear-to-button face.
The face STL has its outward face on the bed; assembly flips it over in Z.
"""
from pathlib import Path
import argparse
import json
import math
import zipfile
import xml.etree.ElementTree as ET

import manifold3d as md
import numpy as np
import trimesh

OUT = Path(__file__).resolve().parent
W, L, DEPTH = 44.0, 130.0, 37.5
WALL, PLATE = 3.0, 2.5
BUTTON_YS = (98.0, 72.0, 46.0)  # index / middle / ring
SCREW_YS = (12.0, 118.0)
SEGMENTS = 96
REAR_LOW = -6.1
JOINT_YS = (12.0, 118.0)
PIN_YS = (9.0, 121.0)


def sculpt_points(points):
    """Smooth, monotone rear deformation; geometry at Z >= 28 stays fixed.

    Preserve the service opening, locating rails and fastener/nut interfaces.
    Both sides of the existing rear wall deform together, retaining the hollow
    structure rather than adding a solid palm block inside the switch cavity.
    """
    p = np.asarray(points, dtype=float).copy()
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    ax = np.minimum(np.abs(x), 22)
    blend_z = 6 + 8 * math.sqrt(2)
    original_rear = np.where(ax <= 8, 0, np.where(
        ax <= 14 + 8 / math.sqrt(2), ax - 8,
        blend_z - np.sqrt(np.maximum(0, 64 - (ax - 14) ** 2))))
    ellipse = np.sqrt(np.maximum(0, 1 - (ax / 22) ** 2))
    palm = 3.5 * np.sin(np.pi * np.clip((y - 18) / 100, 0, 1)) ** 2
    heel = 1.2 * np.exp(-((y - 17) / 9) ** 2)
    target = 16.5 - (19 + palm + heel) * ellipse
    # Shallow positive-X thumb landing; relief is cut into the broad crown.
    thumb = 1.2 * np.exp(-((x - 15.5) / 5.5) ** 2 - ((y - 98) / 13) ** 2)
    # Rounded recessed chevrons, 6 mm pitch and 0.45 mm maximum Z relief.
    d = (y + 0.012 * x ** 2 - 28 + 3) % 6 - 3
    gate = np.clip((y - 22) / 6, 0, 1) * np.clip((108 - y) / 6, 0, 1)
    gate *= np.clip((20 - ax) / 5, 0, 1)
    target += thumb + 0.45 * np.exp(-(d / 0.7) ** 2) * gate
    scale = np.clip(1 - z / 28, 0, 1) ** 3
    reference = (1 - original_rear / 28) ** 3
    amplitude = (target - original_rear) / reference
    # Non-positive amplitude makes Z deformation monotone and expansive.
    assert np.max(amplitude) < 1e-8
    p[:, 2] = z + amplitude * scale
    return p


def sculpt_back(body):
    return body.refine_to_length(0.65).warp_batch(sculpt_points).simplify(0.025)


def box(size, at=(0, 0, 0)):
    return md.Manifold.cube(size).translate(at)


def cylinder(radius, height, at=(0, 0, 0)):
    return md.Manifold.cylinder(height, radius, circular_segments=SEGMENTS).translate(at)


def rounded_rectangle(width, length, radius):
    return md.CrossSection.square((width - 2 * radius, length - 2 * radius)).offset(
        radius, circular_segments=SEGMENTS
    ).translate((-width / 2 + radius, radius))


def rear_profile():
    # Flat 16 mm rear landing, 45-degree shoulders, then an 8 mm side blend.
    # This intentionally replaces the concept's fully curved bed-facing back.
    center_x = W / 2 - 8
    center_z = center_x - 8 + 8 * math.sqrt(2)
    right = [(8.0, 0.0)]
    for angle in np.linspace(-math.pi / 4, 0, 25):
        right.append((center_x + 8 * math.cos(angle), center_z + 8 * math.sin(angle)))
    right.append((W / 2, 46.0))
    contour = [(-8, 0)] + right + [(-x, z) for x, z in right[:0:-1]]
    return md.CrossSection([contour])


def along_y(section, length, y=0):
    # (section x, section y, extrusion z) -> (world x, world z, -world y)
    return section.extrude(length).rotate((90, 0, 0)).translate((0, y + length, 0))


def make_body():
    footprint = rounded_rectangle(W, L, 11)
    outer = along_y(rear_profile(), L) ^ footprint.extrude(DEPTH)
    inner = along_y(rear_profile().offset(-WALL), L + 2, -1)
    inner = inner ^ footprint.offset(-WALL).extrude(DEPTH + 2)
    body = outer - inner

    # Solid screw lugs attach to end walls and rear floor. Each takes a
    # horizontally inserted M3 nut. The roof over the slot is 2.9 mm thick.
    for y in SCREW_YS:
        lower = y < L / 2
        start_y = 2 if lower else y - 6
        lug = box((12, 16, DEPTH), (-6, start_y, 0)) ^ outer
        body = body + lug
        body = body - cylinder(1.7, 12, (0, y, DEPTH - 12))
        nut_r = 5.8 / math.sqrt(3)
        hexagon = [(nut_r * math.cos(math.radians(30 + k * 60)),
                    nut_r * math.sin(math.radians(30 + k * 60))) for k in range(6)]
        nut = md.CrossSection([hexagon]).extrude(2.6).translate((0, y, 32.0))
        slot_y = y - 0.2 if lower else y - 10
        slot = box((6.0, 10.2, 2.6), (-3.0, slot_y, 32.0))
        body = body - (nut + slot)

    # A 6.4 mm round-bottom / peaked-top cable opening, through the lower lug.
    r, zc = 3.2, 21.0
    points = [(r * math.cos(a), zc + r * math.sin(a))
              for a in np.linspace(math.pi, 2 * math.pi, 49)]
    points += [(r, zc), (0, zc + r * math.sqrt(2)), (-r, zc)]
    body = body - along_y(md.CrossSection([points]), 25, -1)

    # Internal tie saddle: 10 mm clear bridge, 4 mm wide, 3 mm thick.
    body = body + box((3, 4, 10), (-8, 25, 2.5))
    body = body + box((3, 4, 10), (5, 25, 2.5))
    body = body + box((16, 4, 3), (-8, 25, 10))
    return sculpt_back(body)


def along_x(solid, x, y, z):
    return solid.rotate((0, 90, 0)).translate((x, y, z))


def split_grip(body):
    # Hidden M3 x 10 cross-bolts through the existing solid end lugs.
    # Head seats at X=-4.5; standard nut seats at X=+2.5.
    for y in JOINT_YS:
        body = body - along_x(cylinder(1.7, 13), -6.5, y, 12)
        # Continue the head counterbore through the left flank so a complete
        # bolt and a straight hex driver can enter from outside the enclosure.
        body = body - along_x(cylinder(3.0, 20.5), -25, y, 12)
        r = 5.8 / math.sqrt(3)
        hexagon = [(r * math.cos(math.radians(30 + k * 60)),
                    r * math.sin(math.radians(30 + k * 60))) for k in range(6)]
        nut = md.CrossSection([hexagon]).extrude(4)
        body = body - along_x(nut, 2.5, y, 12)
    # Separate 3.0 mm dowels in 3.2 mm bores with 0.2 mm clearance at each end.
    for y in PIN_YS:
        body = body - along_x(cylinder(1.6, 6.0), -3, y, 6)
    right, left = body.split_by_plane((1, 0, 0), 0)
    # Plane intersection of the simplified sculpted surface can snap vertices
    # at the seam; bound the resulting volume error to less than 1 mm^3.
    assert abs(left.volume() + right.volume() - body.volume()) < 1.0
    assert abs((left ^ right).volume()) < 1e-5
    # Check fastener and dowel envelopes after splitting, including the tool
    # approach. Use standard M3 socket-head and nut dimensions as allowances.
    for y in JOINT_YS:
        shank = along_x(cylinder(1.5, 10), -4.5, y, 12)
        head = along_x(cylinder(2.75, 3), -7.5, y, 12)
        driver = along_x(cylinder(1.5, 22), -29.5, y, 12)
        for half in (left, right):
            assert abs((half ^ (shank + head + driver)).volume()) < 0.01
    for y in PIN_YS:
        dowel = along_x(make_pin(), -2.8, y, 6)
        for half in (left, right):
            assert abs((half ^ dowel).volume()) < 0.01
    return body, left, right


def make_pin():
    return (md.Manifold.cylinder(0.3, 1.3, 1.5, circular_segments=64)
            + cylinder(1.5, 5.0, (0, 0, 0.3))
            + md.Manifold.cylinder(0.3, 1.5, 1.3, circular_segments=64).translate((0, 0, 5.3)))


def make_face(hole):
    face = rounded_rectangle(W, L, 11).extrude(PLATE)
    for y in BUTTON_YS:
        face = face - cylinder(hole / 2, PLATE + 2, (0, y, -1))
    for y in SCREW_YS:
        face = face - cylinder(1.7, PLATE + 2, (0, y, -1))
    # Locating rails on the inner face. 0.4 mm side clearance in the body.
    for x in (-18.6, 16.8):
        face = face + box((1.8, 76, 2), (x, 28, PLATE))
    # One, two, three recessed identification dots beside the button holes.
    for count, y in enumerate(BUTTON_YS, 1):
        for k in range(count):
            dy = (k - (count - 1) / 2) * 2.8
            face = face - cylinder(0.65, 0.6, (13.3, y + dy, -0.1))
    return face


def make_coupon():
    coupon = rounded_rectangle(78, 30, 3).extrude(PLATE).translate((39, 0, 0))
    for count, (x, d) in enumerate(zip((14, 39, 64), (16.0, 16.2, 16.4)), 1):
        coupon = coupon - cylinder(d / 2, PLATE + 2, (x, 16, -1))
        for k in range(count):
            coupon = coupon - cylinder(0.65, 0.6, (x + (k - (count - 1) / 2) * 2.8, 3, -0.1))
    return coupon


def mesh_of(solid):
    assert solid.status() == md.Error.NoError, solid.status()
    raw = solid.to_mesh()
    mesh = trimesh.Trimesh(vertices=np.asarray(raw.vert_properties)[:, :3],
                           faces=np.asarray(raw.tri_verts), process=True)
    assert mesh.is_watertight and mesh.is_winding_consistent
    assert mesh.volume > 0
    assert len(solid.decompose()) == 1
    return mesh


def write_3mf(path, parts):
    ns = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'
    ET.register_namespace('', ns)
    def tag(t): return '{' + ns + '}' + t
    root = ET.Element(tag('model'), {'unit': 'millimeter', 'xml:lang': 'en-US'})
    ET.SubElement(root, tag('metadata'), {'name': 'Title'}).text = 'Controller v3 - split grip, flat seam faces down'
    resources, build = ET.SubElement(root, tag('resources')), ET.SubElement(root, tag('build'))
    for i, (name, mesh, tx, ty) in enumerate(parts, 1):
        obj = ET.SubElement(resources, tag('object'), {'id': str(i), 'type': 'model', 'name': name})
        node = ET.SubElement(obj, tag('mesh'))
        verts, tris = ET.SubElement(node, tag('vertices')), ET.SubElement(node, tag('triangles'))
        for v in mesh.vertices:
            ET.SubElement(verts, tag('vertex'), dict(zip(('x', 'y', 'z'), (f'{n:.6f}' for n in v))))
        for f in mesh.faces:
            ET.SubElement(tris, tag('triangle'), dict(zip(('v1', 'v2', 'v3'), (str(n) for n in f))))
        ET.SubElement(build, tag('item'), {'objectid': str(i), 'transform': f'1 0 0 0 1 0 0 0 1 {tx} {ty} 0'})
    content = '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'
    rels = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('[Content_Types].xml', content)
        archive.writestr('_rels/.rels', rels)
        archive.writestr('3D/3dmodel.model', ET.tostring(root, encoding='utf-8', xml_declaration=True))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--hole', type=float, default=16.2)
    args = parser.parse_args()
    assert 15.5 <= args.hole <= 17, 'Check the switch drawing before changing mounting size.'
    body, left, right = split_grip(make_body())
    face, coupon, pin = make_face(args.hole), make_coupon(), make_pin()
    face_assembled = face.rotate((0, 180, 0)).translate((0, 0, DEPTH + PLATE))
    assert (body ^ face_assembled).volume() < 1e-5, 'Body and face collide.'
    # A deliberately conservative envelope: 22 mm nut diameter and 26 mm
    # under-panel depth. These are design allowances, not a switch specification.
    for y in BUTTON_YS:
        switch = cylinder(11, 26, (0, y, DEPTH - 26))
        assert (body ^ switch).volume() < 1e-5, 'Switch allowance collides with body.'
        assert (face_assembled ^ switch).volume() < 1e-5, 'Switch allowance collides with locating rails.'
    # Both longitudinal X=0 mating faces on the bed, not upright or curved-back down.
    print_left = left.rotate((0, 90, 0)).translate((-REAR_LOW, 0, 0))
    print_right = right.rotate((0, -90, 0)).translate((DEPTH, 0, 0))
    solids = {'grip-left': print_left, 'grip-right': print_right,
              'faceplate': face, 'hole-fit-coupon': coupon, 'alignment-pin': pin}
    meshes, report = {}, {}
    for name, solid in solids.items():
        mesh = mesh_of(solid)
        meshes[name] = mesh
        mesh.export(OUT / (name + '.stl'))
        report[name] = {'dimensions_mm': mesh.extents.round(3).tolist(),
                        'bounds_mm': mesh.bounds.round(3).tolist(),
                        'volume_cm3': round(mesh.volume / 1000, 3),
                        'triangles': len(mesh.faces), 'watertight': True,
                        'consistent_winding': True, 'connected_components': 1}
    write_3mf(OUT / 'controller-layout.3mf', [
        ('Left grip - flat split face DOWN', meshes['grip-left'], 20, 20),
        ('Right grip - flat split face DOWN', meshes['grip-right'], 95, 20),
        ('Compatible faceplate - outward face DOWN', meshes['faceplate'], 190, 20),
        ('Alignment dowel 1', meshes['alignment-pin'], 130, 180),
        ('Alignment dowel 2', meshes['alignment-pin'], 140, 180)])
    report['assembly'] = {'dimensions_mm': [W, L, round(DEPTH + PLATE - body.bounding_box()[2], 3)],
                          'button_hole_mm': args.hole, 'button_pitch_mm': 26,
                          'body_face_collision_mm3': round(abs((body ^ face_assembled).volume()), 6),
                          'switch_envelope_mm': {'diameter': 22, 'under_panel_depth': 26},
                          'switch_envelope_collision_mm3': 0,
                          'cable_port_nominal_width_mm': 6.4,
                          'back_grip': {'palm_swell_mm': 3.5, 'heel_swell_mm': 1.2,
                                        'thumb_relief_mm': 1.2, 'groove_pitch_mm': 6,
                                        'groove_max_z_relief_mm': 0.45},
                          'body_print_orientation': 'two longitudinal halves, X=0 mating faces flat on bed',
                          'split_plane': 'assembly X=0',
                          'body_half_contact_collision_mm3': round(abs((left ^ right).volume()), 6),
                          'joint_hardware': '2 x M3x10 socket-head cross-bolts, 2 x M3 hex nuts, 2 x printed alignment dowels',
                          'dowel_diameter_mm': 3.0, 'dowel_length_mm': 5.6,
                          'dowel_bore_diameter_mm': 3.2, 'dowel_total_bore_depth_mm': 6.0,
                          'faceplate_compatible_with': 'v1',
                          'bed_layout_mm': [192, 162],
                          'optional_coupon_in_main_layout': False}
    (OUT / 'mesh-validation.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
