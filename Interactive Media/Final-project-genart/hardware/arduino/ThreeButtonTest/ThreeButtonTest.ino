/*
  Arduino Uno: test three two-terminal, normally-open momentary switches.

  Button 1 (cycle art mode):    D3 --- switch --- GND
  Button 2 (color palette):      D2 --- switch --- GND
  Button 3 (hold motion/audio):     D4 --- switch --- GND

  Either terminal can connect to GND. All three GND wires can share GND.
  INPUT_PULLUP supplies the button bias internally; the switches need no
  external resistors or 5V connection. Released = HIGH; pressed/closed = LOW.

  Button LEDs: 1=D11, 2=D10, 3=D9. Each pin connects through its own
  220-330 ohm resistor to an LED anode (+); the LED cathode (-) goes to GND.
  Each LED stays on while its corresponding button is pressed.

  Serial Monitor: 9600 baud. Reports one DOWN/UP per debounced change,
  plus a STATUS line every second, even when no buttons are pressed.
  The Uno's built-in LED stays on while any switch is closed.
  The browser maps these events to actions; the same firmware works as a test
  sketch and as the live controller. Mode/format changes happen once per press.
*/

// Logical button order follows the physical labels, correcting swapped wires.
const byte BUTTON_PINS[] = {3, 2, 4};
const byte LED_PINS[] = {11, 10, 9};
const byte BUTTON_COUNT = sizeof(BUTTON_PINS) / sizeof(BUTTON_PINS[0]);
const unsigned long DEBOUNCE_MS = 30;
const unsigned long STATUS_INTERVAL_MS = 1000;

byte lastReading[BUTTON_COUNT] = {HIGH, HIGH, HIGH};
byte stableState[BUTTON_COUNT] = {HIGH, HIGH, HIGH};
unsigned long lastChangeAt[BUTTON_COUNT] = {0, 0, 0};
unsigned long lastStatusAt = 0;

void setup() {
  Serial.begin(9600);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);

  for (byte i = 0; i < BUTTON_COUNT; i++) {
    digitalWrite(LED_PINS[i], LOW);
    pinMode(LED_PINS[i], OUTPUT);
    pinMode(BUTTON_PINS[i], INPUT_PULLUP);
    lastReading[i] = digitalRead(BUTTON_PINS[i]);
    lastChangeAt[i] = millis();
  }

  Serial.println(F("Three-button test ready. Pins: 1=D3, 2=D2, 3=D4."));
  Serial.println(F("DOWN = pressed/closed; UP = released/open."));
  Serial.println(F("9600 baud. STATUS every second: 1=open, 0=closed."));
}

void loop() {
  const unsigned long now = millis();
  bool anyPressed = false;

  for (byte i = 0; i < BUTTON_COUNT; i++) {
    const byte reading = digitalRead(BUTTON_PINS[i]);

    if (reading != lastReading[i]) {
      lastReading[i] = reading;
      lastChangeAt[i] = now;
    }

    if ((now - lastChangeAt[i] >= DEBOUNCE_MS) &&
        (reading != stableState[i])) {
      stableState[i] = reading;
      Serial.print(F("B:"));
      Serial.print(i + 1);
      Serial.println(stableState[i] == LOW ? F(":DOWN") : F(":UP"));
    }

    const bool pressed = stableState[i] == LOW;
    digitalWrite(LED_PINS[i], pressed ? HIGH : LOW);
    anyPressed = anyPressed || pressed;
  }

  digitalWrite(LED_BUILTIN, anyPressed ? HIGH : LOW);

  if (now - lastStatusAt >= STATUS_INTERVAL_MS) {
    lastStatusAt = now;
    Serial.print(F("STATUS"));
    for (byte i = 0; i < BUTTON_COUNT; i++) {
      Serial.print(F(" D"));
      Serial.print(BUTTON_PINS[i]);
      Serial.print('=');
      Serial.print(stableState[i] == LOW ? 0 : 1);
    }
    Serial.println();
  }
}
