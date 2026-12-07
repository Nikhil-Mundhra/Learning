#!/usr/bin/env python3
"""Render the real v2 rear mesh and compare sections with v1.

Requires the CAD requirements plus matplotlib. Geometry is not AI-generated.
"""
import json
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
import trimesh
import generate_controller as cad

ROOT = Path(__file__).resolve().parent
mesh = trimesh.load(ROOT / 'body.stl')
p = mesh.vertices
# Print (X, Y, Z) -> display (width, rearward depth, height).
u = np.column_stack([p[:, 0], p[:, 1] - cad.DEPTH, p[:, 2]])
fig = plt.figure(figsize=(12, 8), facecolor='#f6f4ef')
ax = fig.add_axes([.02, .11, .57, .75], projection='3d', facecolor='#f6f4ef')
t = u[mesh.faces]
n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
t = t[n @ np.array([.45, .86, .23]) > 1e-8]
ax.add_collection3d(Poly3DCollection(
    t, facecolors='#657780', linewidths=0, antialiased=False,
    shade=True, lightsource=matplotlib.colors.LightSource(azdeg=30, altdeg=50)))
ax.set_xlim(-25, 25)
ax.set_ylim(-40, 8)
ax.set_zlim(0, 130)
ax.set_box_aspect((50, 48, 130))
ax.set_proj_type('ortho')
ax.view_init(elev=13, azim=62)
ax.set_axis_off()
fig.text(.055, .94, 'V2 / SCULPTED BACK GRIP', fontsize=21, color='#26363d')
fig.text(.055, .897, 'Rounded palm swell · shallow thumb saddle · fine recessed grip bands', fontsize=12, color='#485b64')

ys = np.linspace(0, 130, 600)
z = cad.sculpt_points(np.column_stack([np.zeros_like(ys), ys, np.zeros_like(ys)]))[:, 2]
ax2 = fig.add_axes([.66, .51, .28, .32], facecolor='#f6f4ef')
ax2.fill_betweenx(ys, -z, -40, color='#657780', alpha=.17)
ax2.plot(-z, ys, color='#344d59', linewidth=2)
ax2.plot(np.zeros_like(ys), ys, color='#9c9283', linewidth=1.5, linestyle='--')
ax2.plot(np.full_like(ys, -40), ys, color='#657780', linewidth=1)
ax2.set_aspect('equal')
ax2.set_ylim(0, 130)
ax2.set_xlim(-45, 11)
ax2.axis('off')
ax2.set_title('SIDE PROFILE', fontsize=11, color='#344d59', pad=9)
ax2.annotate('Palm swell', xy=(5.5, 70), xytext=(14, 76), fontsize=10, color='#344d59', arrowprops={'arrowstyle': '-', 'color': '#657780', 'lw': .8})
ax2.annotate('Heel support', xy=(3.5, 18), xytext=(14, 18), fontsize=10, color='#344d59', arrowprops={'arrowstyle': '-', 'color': '#657780', 'lw': .8})

xs = np.linspace(-22, 22, 700)
xx = np.abs(xs)
bz = 6 + 8 * np.sqrt(2)
old = np.where(xx <= 8, 0, np.where(xx <= 14 + 8 / np.sqrt(2), xx - 8, bz - np.sqrt(np.maximum(0, 64 - (xx - 14) ** 2))))
new = cad.sculpt_points(np.column_stack([xs, np.full_like(xs, 72), old]))[:, 2]
ax3 = fig.add_axes([.64, .19, .31, .23], facecolor='#f6f4ef')
ax3.fill_between(xs, -new, -37.5, color='#657780', alpha=.17)
ax3.plot(xs, -new, color='#344d59', linewidth=2, label='V2 curved back')
ax3.plot(xs, -old, color='#9c9283', linewidth=1.5, linestyle='--', label='V1 flat / chamfer')
ax3.plot([-22, 22], [-37.5, -37.5], color='#657780', linewidth=1)
ax3.set_aspect('equal')
ax3.set_xlim(-26, 26)
ax3.set_ylim(-40, 12)
ax3.axis('off')
ax3.set_title('MID-GRIP SECTION', fontsize=11, color='#344d59', pad=6)
ax3.legend(loc='lower center', bbox_to_anchor=(.5, -.22), fontsize=9, frameon=False)
fig.text(.055, .055, 'Actual CAD geometry · 130 mm tall · 44 mm wide · approximately 46 mm maximum assembled depth', fontsize=11, color='#344d59')
fig.savefig(ROOT / 'back-grip-preview.png', dpi=160)
