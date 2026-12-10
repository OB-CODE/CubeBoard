# 3x3 macropad - CircuitPython on a Waveshare RP2040-Zero
# Needs the adafruit_hid folder in CIRCUITPY/lib (from the Adafruit CircuitPython library bundle).
#
# Wiring: one pin of every switch -> shared black ground chain -> GND
#         other pin of each switch -> its own red wire -> GP0..GP8 (layout below)

import time
import board
import keypad
import usb_hid
from adafruit_hid.keyboard import Keyboard
from adafruit_hid.keycode import Keycode as K
from adafruit_hid.consumer_control import ConsumerControl
from adafruit_hid.consumer_control_code import ConsumerControlCode as C

OS = "mac"   # change to "windows" to use Windows shortcuts

# Pins in the same 3x3 shape as the keys, seen from the TOP of the keyboard
PINS = (
    board.GP0, board.GP1, board.GP2,
    board.GP3, board.GP4, board.GP5,
    board.GP6, board.GP7, board.GP8,
)

if OS == "mac":
    MOD = K.COMMAND
    # Dictation: needs System Settings > Keyboard > Dictation > Shortcut
    # set to "Press Control Key Twice"
    MIC = [(K.CONTROL,), (K.CONTROL,)]
    SCREENSHOT = (K.COMMAND, K.SHIFT, K.FOUR)       # drag to select an area
else:
    MOD = K.CONTROL
    MIC = (K.GUI, K.H)                              # Windows voice typing
    SCREENSHOT = (K.GUI, K.SHIFT, K.S)              # Snipping Tool

# Same shape as the keys. Kinds of action:
#   tuple            -> keyboard shortcut, e.g. (MOD, K.C)
#   list of tuples   -> shortcuts sent one after another
#   C.something      -> media key
KEYS = [
    C.VOLUME_DECREMENT, C.VOLUME_INCREMENT, MIC,           # orange = mic
    C.PLAY_PAUSE,       C.MUTE,             C.SCAN_NEXT_TRACK,
    (MOD, K.C),         (MOD, K.V),         SCREENSHOT,
]

kbd = Keyboard(usb_hid.devices)
media = ConsumerControl(usb_hid.devices)

# pull=True turns on the RP2040's internal pull-ups; a pressed key pulls its pin to ground.
# keypad also handles debouncing.
keys = keypad.Keys(PINS, value_when_pressed=False, pull=True)

def do(action):
    if isinstance(action, list):
        for step in action:
            kbd.send(*step)
            time.sleep(0.08)
    elif isinstance(action, tuple):
        kbd.send(*action)
    else:
        media.send(action)

while True:
    event = keys.events.get()
    if event and event.pressed:
        print("key", event.key_number)   # shows in the serial console, handy for testing wiring
        do(KEYS[event.key_number])
