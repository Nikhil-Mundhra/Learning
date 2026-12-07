#!/usr/bin/env python3
"""Render the actual flat-on-bed print layout. Requires matplotlib as well as CAD dependencies."""
from pathlib import Path
import numpy as np
import trimesh
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection

ROOT = Path(__file__).resolve().parent
parts = [('grip-left', 20, 20), ('grip-right', 95, 20),
         ('faceplate', 190, 20),
         ('alignment-pin', 130, 180), ('alignment-pin', 140, 180)]
fig = plt.figure(figsize=(12, 8), facecolor='#f6f4ef')
ax = fig.add_axes([.01, .12, .78, .73], projection='3d', facecolor='#f6f4ef', computed_zorder=False)
bed = np.array([[[0, 0, -.2], [250, 0, -.2], [250, 210, -.2], [0, 210, -.2]]])
ax.add_collection3d(Poly3DCollection(bed, facecolors='#dddcd6', edgecolors='#a8aca9', linewidths=.6, zorder=0))
direction = np.array([.23, -.45, .86])
for name, x, y in parts:
    mesh = trimesh.load(ROOT / (name + '.stl'))
    vertices = mesh.vertices + [x, y, 0]
    t = vertices[mesh.faces]
    normals = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    t = t[normals @ direction > 1e-8]
    ax.add_collection3d(Poly3DCollection(
        t, facecolors='#647b85', linewidths=0, antialiased=False, zorder=2,
        shade=True, lightsource=matplotlib.colors.LightSource(azdeg=310, altdeg=55)))
ax.set_xlim(0, 250)
ax.set_ylim(0, 210)
ax.set_zlim(0, 28)
ax.set_box_aspect((250, 210, 28))
ax.set_proj_type('ortho')
ax.view_init(elev=59, azim=-62)
ax.set_axis_off()
fig.text(.045, .94, 'V3 / SPLIT GRIP — FLAT ON THE BED', fontsize=20, color='#26363d')
fig.text(.045, .89, 'Both long mating faces sit at Z = 0. Each handle half is only 22 mm tall.', fontsize=12, color='#485b64')
fig.text(.76, .70, 'LEFT + RIGHT SHELLS', fontsize=11, color='#344d59', va='top')
fig.text(.76, .65, 'Rounded V2 back retained\nInternal M3 joining bolts\nTwo alignment dowels', fontsize=11, color='#485b64', linespacing=1.6, va='top')
fig.text(.76, .45, 'SEPARATE BUTTON FACE', fontsize=11, color='#344d59', va='top')
fig.text(.76, .40, 'Existing faceplate fits\nThree 16.2 mm holes\n26 mm button spacing', fontsize=11, color='#485b64', linespacing=1.6, va='top')
fig.text(.045, .055, 'Actual STL geometry · Prusa MK4S · Generic PETG · 0.4 mm high-flow nozzle · small snug supports retained', fontsize=11, color='#344d59')
fig.savefig(ROOT / 'split-grip-preview.png', dpi=160)
