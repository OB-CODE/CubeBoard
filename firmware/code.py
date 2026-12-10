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
import supervisor
import sys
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
# Three ways to start it:
#  - The web app's Party mode button sends "PARTY" over the USB serial connection.
#    That's instant. The main loop below listens for it.
#  - If the app can't use serial, it writes a new token to show.txt instead. Writing it
#    reloads this file; if the token is one we haven't played, put on a show.
#    The last token played is kept in nvm (survives reloads and unplugging),
#    because this code can't delete show.txt (the drive is read-only to it).
#  - Easter egg: hold the orange key (top right) for 3 seconds. The LED flashes
#    faster and faster while you hold it; let go early and nothing happens.
#    Because of this, the orange key's own action runs when it's released.
SHOW_FILE = "/show.txt"
TOKEN_LEN = 32
BRIGHTNESS = 0.45
EGG_KEY = 2          # the orange key
HOLD_SECONDS = 3.0   # hold this long for the show
BUILDUP_FROM = 0.4   # start the flashes after this much holding, so a tap shows nothing
WEB_BUILDUP = 3.0    # build-up before a web-triggered show, matching the app's 3-2-1

led = digitalio.DigitalInOut(board.NEOPIXEL)
led.direction = digitalio.Direction.OUTPUT


def put(r, g, b):
    k = 255 * BRIGHTNESS
    neopixel_write.neopixel_write(led, bytearray((int(g * k), int(r * k), int(b * k))))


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


def buildup(t, total):
    """White flashes that speed up (1.5 to 14 a second) and brighten over `total` seconds."""
    t = min(max(t, 0), total)
    f0, f1 = 1.5, 14.0
    phase = f0 * t + (f1 - f0) * t ** 3 / (3 * total ** 2)  # integral of a rising flash rate
    v = 0.25 + 0.75 * t / total
    if phase % 1.0 < 0.35:
        put(v, v, v)
    else:
        put(0, 0, 0)


def run_buildup(total):
    start = time.monotonic()
    while True:
        t = time.monotonic() - start
        if t >= total:
            break
        buildup(t, total)
        time.sleep(0.005)


def main_show():
    try:
        for _ in range(6):  # burst
            put(1, 1, 1); time.sleep(0.04)
            put(0, 0, 0); time.sleep(0.04)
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


put(0, 0, 0)
if pending_show():
    print("party mode from the web app")
    run_buildup(WEB_BUILDUP)
    main_show()


def press(n):
    print("key", n)
    try:
        run(KEYS[n])
    except Exception as e:  # noqa: BLE001 - a bad entry shouldn't crash the board
        print("action failed:", e)


KEYS = load_keymap()
keys = keypad.Keys(PINS, value_when_pressed=False, pull=True)
egg_down = None   # when the orange key went down, while it's held
egg_fired = False
serial_buf = ""


def party_requested():
    """True when the web app has sent PARTY over the serial connection."""
    global serial_buf
    n = supervisor.runtime.serial_bytes_available
    if not n:
        return False
    serial_buf = (serial_buf + sys.stdin.read(n))[-16:]
    if "PARTY" in serial_buf:
        serial_buf = ""
        return True
    return False


while True:
    if party_requested():
        print("party mode over serial")
        run_buildup(WEB_BUILDUP)
        main_show()
        keys.events.clear()
        egg_down = None

    event = keys.events.get()
    if event:
        n = event.key_number
        if n == EGG_KEY:
            if event.pressed:
                egg_down, egg_fired = time.monotonic(), False
            else:
                if egg_down is not None and not egg_fired:
                    put(0, 0, 0)
                    press(n)  # a normal tap: run the key's action on release
                egg_down = None
        elif event.pressed:
            press(n)

    if egg_down is not None and not egg_fired:
        held = time.monotonic() - egg_down
        if held >= HOLD_SECONDS:
            egg_fired = True
            print("easter egg!")
            main_show()
            keys.events.clear()  # ignore presses made during the show
            egg_down = None
        elif held >= BUILDUP_FROM:
            buildup(held - BUILDUP_FROM, HOLD_SECONDS - BUILDUP_FROM)
