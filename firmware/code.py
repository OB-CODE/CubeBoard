# CubeBoard - 3x3 macropad firmware (CircuitPython, Waveshare RP2040-Zero)
#
# Key actions live in keymap.json on the CUBEBOARD drive, so they can be edited
# with the CubeBoard web configurator (or by hand). Saving keymap.json makes
# CircuitPython reload this file automatically.
#
# Needs the adafruit_hid folder in CUBEBOARD/lib (Adafruit CircuitPython bundle).
#
# Wiring: one pin of every switch -> shared ground chain -> GND
#         other pin of each switch -> GP0..GP8, laid out as seen from the top:
#             0 1 2
#             3 4 5
#             6 7 8

import json
import time
import board
import digitalio
import keypad
import microcontroller
import neopixel_write
import usb_hid
from adafruit_hid.keyboard import Keyboard
from adafruit_hid.keycode import Keycode
from adafruit_hid.keyboard_layout_us import KeyboardLayoutUS
from adafruit_hid.consumer_control import ConsumerControl
from adafruit_hid.consumer_control_code import ConsumerControlCode

PINS = (
    board.GP0, board.GP1, board.GP2,
    board.GP3, board.GP4, board.GP5,
    board.GP6, board.GP7, board.GP8,
)

# Used if keymap.json is missing or can't be read
DEFAULT_KEYS = [
    {"type": "media", "code": "VOLUME_DECREMENT"},
    {"type": "media", "code": "VOLUME_INCREMENT"},
    {"type": "sequence", "steps": [["CONTROL"], ["CONTROL"]]},
    {"type": "media", "code": "PLAY_PAUSE"},
    {"type": "media", "code": "MUTE"},
    {"type": "media", "code": "SCAN_NEXT_TRACK"},
    {"type": "shortcut", "keys": ["COMMAND", "C"]},
    {"type": "shortcut", "keys": ["COMMAND", "V"]},
    {"type": "shortcut", "keys": ["COMMAND", "SHIFT", "FOUR"]},
]


def keycodes(names):
    """Turn ["COMMAND", "C"] into Keycode values; unknown names are skipped."""
    codes = []
    for name in names:
        code = getattr(Keycode, str(name).upper(), None)
        if code is None:
            print("unknown key:", name)
        else:
            codes.append(code)
    return codes


def load_keymap():
    try:
        with open("/keymap.json") as f:
            data = json.load(f)
        keys = data["keys"]
        if len(keys) != 9:
            raise ValueError("keymap.json needs exactly 9 keys")
        print("loaded keymap.json:", data.get("name", ""))
        return keys
    except Exception as e:  # noqa: BLE001 - any problem falls back to defaults
        print("using default keys:", e)
        return DEFAULT_KEYS


kbd = Keyboard(usb_hid.devices)
layout = KeyboardLayoutUS(kbd)
media = ConsumerControl(usb_hid.devices)


def run(action):
    kind = action.get("type")
    if kind == "media":
        code = getattr(ConsumerControlCode, action.get("code", ""), None)
        if code is not None:
            media.send(code)
    elif kind == "shortcut":
        codes = keycodes(action.get("keys", []))
        if codes:
            kbd.send(*codes)
    elif kind == "sequence":
        for step in action.get("steps", []):
            codes = keycodes(step)
            if codes:
                kbd.send(*codes)
            time.sleep(action.get("delay", 0.08))
    elif kind == "text":
        layout.write(action.get("text", ""))
    # "none" or anything else: do nothing


# ---------- light show ----------
# The web app's "Don't push" button writes a new token to show.txt. Writing it
# reloads this file; if the token is one we haven't played, put on a show.
# The last token played is kept in nvm (survives reloads and unplugging),
# because this code can't delete show.txt (the drive is read-only to it).
SHOW_FILE = "/show.txt"
TOKEN_LEN = 32
BRIGHTNESS = 0.45


def pending_show():
    try:
        with open(SHOW_FILE) as f:
            token = f.read().strip().encode()[:TOKEN_LEN]
    except OSError:
        return False
    if not token:
        return False
    token = token + b" " * (TOKEN_LEN - len(token))
    if bytes(microcontroller.nvm[0:TOKEN_LEN]) == token:
        return False
    microcontroller.nvm[0:TOKEN_LEN] = token  # mark as played first, so a crash can't loop it
    return True


def hsv(h, s=1.0, v=1.0):
    i = int(h * 6) % 6
    f = h * 6 - int(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    return [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)][i]


def light_show():
    led = digitalio.DigitalInOut(board.NEOPIXEL)
    led.direction = digitalio.Direction.OUTPUT

    def put(r, g, b):
        k = 255 * BRIGHTNESS
        neopixel_write.neopixel_write(led, bytearray((int(g * k), int(r * k), int(b * k))))

    try:
        for _ in range(6):  # alarm strobe
            put(1, 1, 1); time.sleep(0.05)
            put(0, 0, 0); time.sleep(0.08)
        for _ in range(4):  # red alert
            put(1, 0, 0); time.sleep(0.18)
            put(0, 0, 0); time.sleep(0.12)
        start = time.monotonic()
        while time.monotonic() - start < 3.0:  # rainbow, speeding up
            t = time.monotonic() - start
            put(*hsv((t * (0.4 + t * 0.5)) % 1.0)); time.sleep(0.01)
        for i in range(12):  # orange / blue ping-pong
            put(*((1, 0.35, 0) if i % 2 else (0.2, 0.3, 1))); time.sleep(0.1)
        for _ in range(2):  # orange breathe out
            for j in list(range(0, 50)) + list(range(50, -1, -1)):
                v = (j / 50) ** 2
                put(v, 0.35 * v, 0); time.sleep(0.012)
    finally:
        put(0, 0, 0)
        led.deinit()


if pending_show():
    print("someone pushed it")
    light_show()


KEYS = load_keymap()
keys = keypad.Keys(PINS, value_when_pressed=False, pull=True)

while True:
    event = keys.events.get()
    if event and event.pressed:
        print("key", event.key_number)
        try:
            run(KEYS[event.key_number])
        except Exception as e:  # noqa: BLE001 - a bad entry shouldn't crash the board
            print("action failed:", e)
