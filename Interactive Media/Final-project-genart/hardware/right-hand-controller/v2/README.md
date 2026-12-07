# Controller v2 — sculpted back grip

Open **controller-mk4s-pla.3mf** as a project in PrusaSlicer. This revision replaces v1's flat/chamfered rear with a rounded, textured palm surface. The v1 files remain available in the sibling `v1` directory.

## Grip changes

- Continuous rounded rear cross-section instead of the broad rear flat and 45° shoulders.
- A gradual palm swell, adding up to 3.5 mm to the base rounded rear profile through the middle of the handle.
- A shallow 1.2 mm relief on the positive-X upper flank for the right thumb. Positive X is the right side when looking at the button face with the cable down.
- Rounded recessed traction bands, 6 mm apart, with up to 0.45 mm Z relief. They curve across the rear instead of forming sharp raised ribs.
- A small 1.2 mm heel swell near the cable end to help resist slipping.

The intended grip is still index on Flow, middle finger on Voronoi and ring finger on Waves. The pinky supports the lower plain region; the palm and thumb brace the curved back. These ergonomic benefits are design intentions; the part has not been physically tested.

## Compatibility and dimensions

| Feature | V2 |
| --- | --- |
| Height × width × maximum assembled depth | 130 × 44 × approximately 46 mm |
| Body STL in supplied upright print orientation | 44 × approximately 43.5 × 130 mm |
| Faceplate | Identical to v1; reuse an existing v1 faceplate |
| Mounting holes / pitch | Three 16.2 mm holes / 26 mm |
| Switch space checked behind each hole | 22 mm diameter × 26 mm deep |
| Face attachment | Two M3 × 10 mm screws and two standard M3 hex nuts |
| Rear wall | Nominally at least approximately 3 mm, thickened across the palm region |
| Cable opening / internal cable-tie saddle | Retained from v1; the opening follows the rear deformation slightly |

The exact switch model remains unspecified. Test its shank, bezel, nut, thread reach, terminals and insulated wire bends. The supplied hole coupon is unchanged: one recessed dot = 16.0 mm, two dots = 16.2 mm, three dots = 16.4 mm. Print it first if you have not already checked your switch fit. The faceplate's identification dots correspond to Flow, Voronoi and Waves from top to bottom.

## Print setup — changed from v1

The body is now **upright, cable end down**, with the long axis vertical and the front opening facing sideways. Do not rotate it onto the curved back. This keeps support contact away from the palm-contact surface.

The project embeds settings derived from the same official PrusaSlicer 2.9.6 MK4S HF0.4 / Generic PLA / 0.20 mm STRUCTURAL presets as v1:

- 0.4 mm high-flow nozzle, 0.20 mm layers and first layer.
- Four perimeters, five top/bottom layers, 15% gyroid infill.
- **Organic automatic supports from the build plate**, with a 0.2 mm contact distance.
- **5 mm brim**, no skirt.
- Faceplate outward/dotted side down, locating rails up; coupon flat on the bed.

Select your actual filament before slicing. All three objects are separate, so you can print only the new body if you already have the v1 face and coupon. The baseline full-plate estimate is recorded in `slicer-validation.json`; it includes the body, face and coupon together.

Remove the brim and internal supports through the open face before assembly. Clear support strands from the nut insertion slots, cable opening and tie saddle. Check that the nuts slide fully under the retaining roofs. Take care with the shallow nut slots; do not force a screw into an obstructed nut pocket.

## Assembly

1. Slide M3 nuts into the two side-access pockets from the open cavity. The lower pocket opens upward; the upper pocket opens downward.
2. Mount the switches through the outward/dotted side of the faceplate and secure their supplied nuts on the inner side.
3. Pass the cable through the cable-end opening and secure its jacket to the internal saddle with a small cable tie. Protect the jacket at the opening with a suitable sleeve if needed. Leave a service loop and insulate all terminals.
4. Wire the existing three INPUT_PULLUP inputs to D2/D3/D4 and the other contact of each unlit, normally-open momentary switch to common GND. LEDs or additional feedback modules need additional wiring. Keep the Uno and display external.
5. Seat the unchanged faceplate rails and fit the two M3 × 10 mm screws gently into the captive nuts. Keep wires clear of the seam.
6. Check that each button returns freely and that a relaxed grip does not keep a button pressed; holds of about half a second trigger secondary actions in the current application.

## Files and regeneration

- `controller-mk4s-pla.3mf`: arranged geometry and embedded printer/print/filament settings.
- `controller-layout.3mf`: geometry-only bed layout.
- `body.stl`, `faceplate.stl`, `hole-fit-coupon.stl`: individual meshes in print orientations.
- `back-grip-preview.png`: actual CAD rear view, side profile and v1/v2 cross-section comparison. This is not an AI-generated image.
- `generate_controller.py`, `requirements.txt`: CAD source and dependencies.
- `prepare_prusa_project.py`, `mk4s-pla-0.4hf.ini`: project packaging and baseline configuration.
- `render_preview.py`: optional preview renderer; also requires matplotlib.
- `mesh-validation.json`, `slicer-validation.json`: check results and their limits.

After installing `requirements.txt` in a virtual environment:

```sh
python generate_controller.py --hole 16.2
python prepare_prusa_project.py --slicer '/Applications/Original Prusa Drivers/PrusaSlicer.app/Contents/MacOS/PrusaSlicer'
```

Changing the hole parameter regenerates the included faceplate; the supplied default face is geometrically identical to v1. Regenerate the preview with `python render_preview.py` if matplotlib is installed, then run the project packager to include it as the thumbnail. The packager uses a temporary PrusaSlicer settings directory and does not modify saved user preferences.

## Verification

The generator checks connected, watertight meshes, body/face interference, and three switch clearance envelopes. Each exported STL is reloaded and checked. The actual final 3MF is reopened and sliced in PrusaSlicer 2.9.6 with its embedded MK4S settings and organic supports. A numerical sample of the deformed rear wall also checks that the sculpting has not created a thin grip surface; this is an approximate sampling check, not a full wall-thickness certificate. The rear surface is simplified with a 0.025 mm tolerance.

The design has not been physically printed, measured or fitted to your hand or exact switches. Start with the switch coupon and check hand fit on the first body print.
