# Controller v3 — split grip, flat printing, Generic PETG

Open **controller-mk4s-petg.3mf** with **File → Open Project** in PrusaSlicer. The handle body is split into left and right halves. **Both long, flat mating faces are already on the bed at Z = 0**. The button faceplate remains a separate, compatible part.

## Print layout and settings

- Printer: Original Prusa MK4S with 0.4 mm high-flow nozzle.
- Filament: **Generic PETG @MK4S HF0.4**, resolved from PrusaSlicer 2.9.6's bundled official presets.
- Preset temperatures: 250 °C nozzle; bed 85 °C first layer / 90 °C afterward. Check these against your spool before exporting print code.
- 0.20 mm layers, four perimeters, five top/bottom layers, 15% gyroid infill.
- Small snug supports from the build plate, 30° threshold. Bridges are excluded from automatic support, so the short cavity spans are allowed to bridge. This is a support reduction, not a support-free design.
- 3 mm brim, no skirt. Clean the mating faces and brim edges before assembly.

The two halves print only **22 mm high**, rather than 130 mm upright. Their approximate individual dimensions are 43.5 × 130 × 22 mm in the supplied print orientation. The assembled enclosure keeps the v2 palm swell, thumb saddle and grip bands: approximately **130 tall × 44 wide × 46 deep mm**.

The project contains five independently selectable objects: left shell, right shell, **one button faceplate**, and two copies of the alignment dowel. The small three-hole fit coupon is an optional standalone STL and is not on the main print bed. If you already have the original faceplate and have checked the switch fit, print only the two new shells and two dowels.

## Support comparison

The final project was reopened and sliced with its embedded Generic PETG settings. The v2 upright geometry was also re-sliced with Generic PETG for comparison. The new split layout and bridge-aware settings reduce calculated support extrusion from approximately **9.31 g to 3.97 g — 57% less**. The prior upright settings used organic supports, a 40° threshold and supported bridges; the v3 settings use compact snug supports, 30° and skip bridge support. The comparison therefore measures the finished print setups, not orientation alone.

Full-plate estimate: **4 h 6 min / 88.90 g**, including the single faceplate and two dowels. The optional fit coupon is excluded. Estimates are from PrusaSlicer, not a physical print. The numerical details are in `slicer-validation.json`.

## Joining the halves

The split runs through the centre of the palm grip, parallel to its length. Two dowels align the halves; two hidden cross-bolts clamp the existing end lugs together. The left flank has a small 6 mm access opening near each end so a whole screw and a straight hex driver can enter. The screw heads seat inside, clear of the central palm surface.

Additional hardware for the split joint:

- **2 × M3 × 10 mm socket-head screws**, approximately 5.5 mm head diameter / 3 mm head height.
- **2 × standard M3 hex nuts**, approximately 5.5 mm across flats / 2.4 mm thick.
- **2 × printed alignment dowels**, supplied in the project: 3.0 mm diameter × 5.6 mm long. Mating holes are 3.2 mm diameter and 3 mm deep in each half.
- A suitable 2.5 mm hex driver for the socket-head screws.

The removable faceplate still uses its original **two M3 × 10 mm screws and two M3 nuts**, in addition to the two cross-bolts above. Total enclosure hardware is therefore four screws and four nuts.

## Assembly

1. Remove supports from the hollow interiors, clear the 6 mm side access openings and nut pockets, and remove brim material from both mating faces. Confirm that the halves sit flush without rocking. Deburr the seam gently so it does not leave a ridge down the palm surface.
2. Seat the two new cross-bolt nuts in the hex pockets on the inner faces of the right shell's end lugs. These pockets align with the new side access openings when the halves are together. They are distinct from the original faceplate nut slots near the front rim.
3. Fit the two printed dowels into one half's seam holes. Check their fit gently before joining the halves; do not force an oversized printed dowel into PETG. Bring the two shells together and check the cable port and front rim alignment.
4. Insert the two M3 × 10 mm socket-head cross-bolts through the left flank's access openings. Use the straight hex driver through those openings to engage the captive nuts. Tighten gently until the seam closes. The bolts' heads sit on internal shoulders.
5. Insert the two original faceplate nuts into the front-rim pockets. The cable-end pocket opens toward the top of the handle; the upper pocket opens toward the cable end.
6. Mount the three momentary switches through the dotted/outward side of the faceplate and secure their supplied retaining nuts inside. Wire the three INPUT_PULLUP signals to D2/D3/D4 and the other contact of each unlit normally-open switch to common GND. LEDs or feedback modules need their own wiring. The Uno and display stay external.
7. Route the cable through the bottom opening, secure its jacket to the internal tie saddle, insulate all terminals and leave a service loop. Keep wires away from the seam, front rim and screw pockets.
8. Seat the faceplate locating rails and fit its two original M3 screws. Check that all buttons return freely and that holding the grip does not keep a button pressed. Holds of about half a second trigger secondary actions in the current application.

## Switch fit

The button faceplate is geometrically unchanged from v1/v2: three **16.2 mm** holes at **26 mm** pitch. Checked switch allowances remain 22 mm diameter × 26 mm depth behind the panel; these are design allowances, not a specification for your unknown switch model.

The optional fit coupon is a calibration strip, not a second button panel. It uses one recessed dot for 16.0 mm, two for 16.2 mm and three for 16.4 mm. Import `hole-fit-coupon.stl` separately if you want to test your switches through a 2.5 mm panel. Check shank, retaining nut, thread reach, terminals and wire bends. Do not scale the complete controller to change the hole diameter.

## Files and regeneration

- `controller-mk4s-petg.3mf`: recommended, includes flat-on-bed geometry and embedded MK4S/Generic PETG settings.
- `controller-layout.3mf`: geometry-only arrangement.
- `grip-left.stl`, `grip-right.stl`: the two shell halves, already oriented with split faces down.
- `alignment-pin.stl`: print two; both instances are included in the 3MF.
- `faceplate.stl`: the single compatible button panel.
- `hole-fit-coupon.stl`: optional calibration strip, excluded from the main project layout.
- `generate_controller.py`, `requirements.txt`: CAD source and dependencies.
- `prepare_prusa_project.py`, `mk4s-petg-0.4hf.ini`: project packaging and printer/filament configuration.
- `render_preview.py`, `split-grip-preview.png`: actual-model print-layout rendering; renderer additionally requires matplotlib.
- `mesh-validation.json`, `slicer-validation.json`: geometry, bed-contact, settings and support comparison checks.

With the requirements installed in a virtual environment:

```sh
python generate_controller.py --hole 16.2
python prepare_prusa_project.py --slicer '/Applications/Original Prusa Drivers/PrusaSlicer.app/Contents/MacOS/PrusaSlicer'
```

If matplotlib is installed, run `python render_preview.py` before the packager to refresh the thumbnail. The packager uses a temporary settings directory and does not change saved user preferences. Previous v1/v2 deliverables remain in their own directories.

## Verification limits

Each exported STL is reloaded and checked for watertightness and consistent winding. Both halves have approximately 1,577 mm² of flat seam contact on the bed. The generator checks assembled body/face clearance, the three switch envelopes, dowels, cross-bolt shanks/heads and straight-driver approaches. A bounded sub-1 mm³ numerical volume difference is allowed when cutting the simplified rear mesh at the seam.

The final PETG 3MF is reopened and sliced in PrusaSlicer 2.9.6, with all five objects on the bed and support toolpaths present. These are digital checks. Joint tolerances, PETG bridge quality and hand fit have not been physically tested.
