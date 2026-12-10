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
import keypad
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
