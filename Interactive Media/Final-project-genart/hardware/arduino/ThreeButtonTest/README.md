# Arduino Uno — three-button wiring test

Two terminals are normal for a simple pushbutton: pressing it connects the two contacts. The contacts have no polarity. This sketch assumes normally-open momentary buttons; they connect while pressed and disconnect on release.

## Wiring

Disconnect USB while wiring. Connect one terminal of each button to its input pin and the other terminal to GND:

| Button | Input | Other terminal | LED output |
| --- | --- | --- | --- |
| 1 — Cycle Flow / Voronoi / Waves | D3 | GND | D11 |
| 2 — Cycle color palette | D2 | GND | D10 |
| 3 — Pause while held; release to resume | D4 | GND | D9 |

The firmware maps the inputs in the order `{3, 2, 4}` to match the physical button labels. This corrects the swapped button 1/2 wires in software. Upload this version to apply the correction; physical button 1 will then send `B:1:DOWN` / `B:1:UP`, and physical button 2 will send `B:2:DOWN` / `B:2:UP`.

All three ground wires can join together and use one Uno GND pin. Either switch terminal can be the ground side. The code uses `INPUT_PULLUP`, so no external resistor or 5V wire is needed. An open/released button reads HIGH; closing it connects the input to ground and reads LOW. This follows Arduino's [InputPullupSerial example](https://docs.arduino.cc/built-in-examples/digital/InputPullupSerial).

For each LED, connect its output pin through a separate **220–330 Ω series resistor** to the LED's anode (+, usually the longer leg), and connect its cathode (−) to common GND. Each LED follows its button's debounced state: on while held, off when released. The switches use the internal pull-ups; the LEDs require these series resistors.

## Upload and try it

1. Open `ThreeButtonTest.ino` in the Arduino IDE.
2. Connect the Uno by USB, select **Arduino Uno** and its port, and upload.
3. Open **Serial Monitor** and select **9600 baud**. Re-upload the updated sketch if the board still has the earlier 115200-baud version.
4. With every button released, a status line should appear once per second, even if you missed the startup messages:

```text
STATUS D3=1 D2=1 D4=1
```

Here `1` means open/released and `0` means closed/pressed. This makes serial output visible without operating the switches.

5. Press and release each button. Button 1 should also print:

```text
B:1:DOWN
B:1:UP
```

Buttons 2 and 3 print the same messages with their own number. The matching D11/D10/D9 LED lights while its button is held, and the built-in LED lights while any button is held. Pressing multiple buttons together also works. Each switch is independently debounced for 30 ms using `millis()`, following the approach in Arduino's [Debounce example](https://docs.arduino.cc/built-in-examples/digital/Debounce).

If the monitor is completely blank after uploading, confirm the selected Uno port, keep the monitor at 9600, and press the board's RESET button. The once-per-second status line should continue without any button wiring connected; lack of button events alone would not explain a missing status line.

In Arduino IDE 2, select the **Serial Monitor** tab in the bottom panel; **Output** contains compilation/upload messages rather than live serial data. Disconnect the project's browser controller and other serial readers before opening Serial Monitor. If output remains blank, unplug USB before removing external wiring, then reconnect the Uno by USB alone and try again.

If DOWN appears on one press and UP only on the next press, the part is a latching switch rather than a momentary button. If it reports UP when pressed and DOWN when released, it may be normally closed. The sketch still shows the electrical contact changes.

## Use with the synth

The browser maps the DOWN/UP events to the actions above. Upload the current sketch once to apply the swapped-button correction, and refresh the browser to load the matching status parser. After that, the same firmware works for both Serial Monitor and the synth.

Close Serial Monitor to free the USB port. Serve `standalone-prototype/` locally, click **Connect controller**, and choose the Uno's USB serial port in a browser supporting native [Web Serial](https://developer.chrome.com/docs/capabilities/serial). Communication runs at 9600 baud. Startup text is ignored and the once-per-second STATUS line recovers missed press/release edges without repeating actions. Disconnecting releases a held physical pause.

Check the separate **USB: receiving** indicator. **Disconnect controller** only means that the port is open; the receiving indicator confirms valid board data is arriving. **USB: no button data** means the port is open but valid button packets have stopped. Dev Mode (**D**) shows the last USB message. Close other tabs that are connected to the same board before retrying.

Button 1 cycles the active brush, starting from Flow → Voronoi → Waves → Flow; previously drawn marks stay in the composition. Button 2 cycles the active brush’s colors and musical harmony, matching keyboard P. Use A or the toolbar for orientation. Button 3 freezes animation and audio while down; gestures can still edit the frozen composition. Releasing it resumes motion and enabled audio. A long press does not trigger the earlier undo, palette or export mappings; those actions remain available in the app.

The firmware transports button state; it does not implement the later OLED or haptic outputs.
