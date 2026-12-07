# Three-button right-hand controller — printable v1

Open **controller-mk4s-pla.3mf** using **File → Open Project** in PrusaSlicer. This is an editable model and settings project, with three separate objects already on the bed: body, faceplate, and hole-fit coupon. Select the actual filament you will load, then slice and review the preview before exporting G-code.

## Grip and dimensions

Hold the handle upright with the cable downward. The top button is Flow under the right index finger, the middle is Voronoi under the middle finger, and the bottom is Waves under the ring finger. The pinky supports the plain lower end; the thumb and palm brace the opposite side.

| Feature | Dimension / design allowance |
| --- | --- |
| Assembled enclosure, excluding buttons and cable | 130 tall × 44 wide × 40 deep mm |
| Body STL in its print orientation | 44 × 130 × 37.5 mm |
| Front panel thickness | 2.5 mm |
| Faceplate STL maximum height, including inner rails | 4.5 mm |
| Nominal body wall | 3 mm |
| Button mounting holes | 3 × 16.2 mm |
| Button centre spacing | 26 mm |
| Button centres measured up from cable end | 46, 72, 98 mm |
| Checked space for each switch behind the panel | 22 mm diameter × 26 mm deep |
| Rear clearance below that switch envelope at its centre | 8.5 mm |
| Cable port | 6.4 mm round-bottom opening, peaked top |
| Fasteners | 2 × M3 × 10 mm pan/button-head screws, 2 × standard M3 hex nuts |
| Nut pockets | 5.8 mm across flats, 2.6 mm high; 6 mm wide insertion mouths |

The switch envelope is a CAD clearance allowance, **not a verified specification for your switches**. Confirm the real mounting shank, bezel, retaining nut, thread reach, terminals and insulated wire bends. The exact pushbutton model has not been supplied. A 16 mm product name alone does not specify these dimensions. For comparison, [Adafruit's 16 mm pushbutton](https://www.adafruit.com/product/1505) is approximately 18 mm across and 29.4 mm long overall.

## What the images show

- **right-hand-grip-concept.png:** AI-generated ergonomic illustration using the previous concept as a reference. It demonstrates the intended finger positions. The cosmetic grooves, engraved names, colour rings and rubber cable boot pictured are not included in the print meshes.
- **printable-model-preview.png:** rendering of the actual STL geometry. The printable version has a 16 mm wide rear bed landing with 45° shoulders blended into the sides. This makes the two main parts printable in the supplied orientations. The face uses recessed identification dots instead of engraved text: one dot Flow, two Voronoi, three Waves.

## MK4S baseline

The included project uses PrusaSlicer 2.9.6's official bundled profiles for **Original Prusa MK4S HF0.4 nozzle**, **0.20mm STRUCTURAL @MK4S 0.4**, and **Generic PLA @MK4S HF0.4**, with these overrides:

- 0.20 mm layers and first layer; four perimeters.
- Five top and bottom solid layers; 15% gyroid infill.
- Supports off, brim off, skirt off.
- Body on the small flat rear landing, cavity facing up.
- Faceplate outward face on the bed, locating rails facing up.
- All three objects fit within a 196 × 130 mm footprint on the MK4S bed.

The 0.4 mm high-flow nozzle matches the [stock MK4S specification](https://www.prusa3d.com/product/original-prusa-mk4s/). If yours has a different nozzle, choose its actual printer preset. PLA is an assumed first-prototype material; change the filament preset if using another material. The cable opening has a peaked top; the internal tie saddle and nut-slot roofs require short bridges. Slicing with supports off has been checked, but bridge quality and ergonomics have not been physically tested.

## Print the hole coupon first

The three holes are identified by recessed dots:

| Dots | Hole diameter |
| --- | --- |
| One | 16.0 mm |
| Two | 16.2 mm |
| Three | 16.4 mm |

Print only **hole-fit-coupon.stl** first, at 100% scale, using the intended material and settings. Check the actual switch through the hole and tighten its nut gently against the 2.5 mm panel. Choose a sliding fit; avoid forcing a threaded switch through a tight hole. If another hole fits better, regenerate the face using the command below. Scaling the whole part also changes screw spacing and the grip size.

## Assembly

1. Remove any bridge strands from the nut slots and tie saddle. Slide one standard M3 hex nut into each side-access pocket from the open cavity. The lower pocket opens toward the top; the upper pocket opens toward the cable end. Nuts sit beneath the solid roof, which carries the screw load.
2. Mount three normally-open, momentary pushbuttons through the face from the outward/dotted side. Fit their supplied retaining nuts on the inner side. The two long rails belong inside the enclosure.
3. Wire the three switches. For the existing project's INPUT_PULLUP plan, one contact of each switch goes to a separate input D2/D3/D4, and the other contacts share GND. This four-conductor arrangement assumes unlit two-contact switches. Illuminated switches and additional feedback modules need their own wiring.
4. Feed the cable through the bottom opening and secure its jacket to the internal saddle with a small cable tie. Add a suitable sleeve at the opening if needed to protect the jacket. Leave enough service loop to open the face without pulling on the switch terminals. Insulate the terminals and keep wires out of the panel seam and screw pockets.
5. Seat the locating rails in the body opening. Fit the two M3 × 10 mm screws through the face into the captive nuts. Tighten gently; this is a printed plastic enclosure.
6. Check that the grip stays secure without holding down a button, and that every button returns freely. The current application assigns secondary actions to holds of about half a second.

The Uno and display stay in the external desk enclosure. Buttons, electronics, cable, cable tie, screws and nuts are purchased parts.

## Files and regeneration

- **controller-mk4s-pla.3mf:** recommended, includes geometry, arranged objects and full MK4S/PLA settings.
- **controller-layout.3mf:** geometry-only layout for use with your own settings.
- **body.stl**, **faceplate.stl**, **hole-fit-coupon.stl:** individual meshes, millimetre dimensions, already oriented for printing.
- **mk4s-pla-0.4hf.ini:** baseline printer/print/filament settings, resolved from bundled official presets.
- **mesh-validation.json** and **slicer-validation.json:** geometry and slicer checks.
- **generate_controller.py**, **prepare_prusa_project.py**, **requirements.txt:** editable CAD generator and project packaging source.

Use a virtual environment to install `requirements.txt`, then run:

```sh
python generate_controller.py --hole 16.2
python prepare_prusa_project.py --slicer '/Applications/Original Prusa Drivers/PrusaSlicer.app/Contents/MacOS/PrusaSlicer'
```

The generator checks connected, closed meshes, assembled body/face interference, and three conservative switch envelopes. `prepare_prusa_project.py` invokes PrusaSlicer using an isolated temporary settings directory, then embeds the full resolved print configuration in its native 3MF metadata format. It does not change your saved PrusaSlicer preferences.

## Verification limits

Validated using manifold3d, a reload of each exported STL, and a fresh command-line slice of the final 3MF in PrusaSlicer 2.9.6. The sliced project's embedded printer, nozzle, material, wall, infill and support settings are checked. This is a fabrication prototype; it has not yet been printed or fitted to your specific switches or hand.
