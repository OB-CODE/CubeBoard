# CubeBoard

A tiny 3×3 macropad: a 3D-printed case, nine MX-style switches, a Waveshare RP2040-Zero running CircuitPython, and a React web page for changing what the keys do.

```
firmware/   CircuitPython files that go on the board's drive
web/        React configurator (edits keymap.json on the board)
hardware/   STL files for the case, base plate and keycaps
```

## Firmware

1. Install CircuitPython for the **Waveshare RP2040-Zero** (hold BOOT while plugging in, drag the `.uf2` onto `RPI-RP2`).
2. Copy `adafruit_hid` from the Adafruit CircuitPython library bundle into `lib/` on the drive.
3. Copy everything in `firmware/` onto the drive: `code.py`, `keymap.json` and (optionally) `boot.py`, which renames the drive to CUBEBOARD. Unplug and replug for the rename.

Key actions live in `keymap.json`. Saving it makes the board reload within a second or two.

### Wiring

One pin of every switch goes to a shared ground chain on `GND`. The other pin of each switch goes to its own GPIO, laid out as seen from the top:

```
GP0 GP1 GP2
GP3 GP4 GP5
GP6 GP7 GP8
```

No power wires are needed: the board is powered over USB and uses internal pull-ups.

### keymap.json

Nine entries, top-left to bottom-right. Each is one of:

```json
{ "type": "media",    "code": "VOLUME_INCREMENT" }
{ "type": "shortcut", "keys": ["COMMAND", "SHIFT", "FOUR"] }
{ "type": "sequence", "steps": [["CONTROL"], ["CONTROL"]] }
{ "type": "text",     "text": "hello" }
{ "type": "none" }
```

Names are `adafruit_hid` `Keycode` / `ConsumerControlCode` names. Any entry can have a `"label"` for the configurator.

## Configurator

```bash
cd web
npm install
npm run dev
```

Open the local address it prints in **Chrome or Edge**, click **Connect CubeBoard** and pick the CUBEBOARD drive. Edit the keys, then click **Save to board**.

It uses the browser's File System Access API to read and write `keymap.json` directly on the drive. Nothing is uploaded anywhere. Safari and Firefox don't support writing to folders, so they can't save.

Pushing to `main` also deploys it to GitHub Pages, once Pages is enabled in the repo settings (Settings → Pages → Source: GitHub Actions).

## Hardware

- `case_top.stl`: case with integrated 1.5 mm switch plate and four M3 heat-set insert posts. Print top-down.
- `base_plate.stl`: base with board cradle, a lip over the board's far end and a slotted post for the USB strap; fixes to the case with 4 × M3 × 6 screws.
- `usb_strap.stl`: strap that clamps the USB-C port, with a bezel that frames the port in the wall slot. Its tongue slides into the post; the other end takes one heat-set insert and one M3 × 6 screw from under the base. Print as oriented, bezel face down.
- `keycap_dsa_mx.stl`: DSA-style keycap with a 1.4 × 4.1 mm MX socket. Print top-down.

Parts: Waveshare RP2040-Zero, 9 MX-compatible switches, 5 M3 × 5.7 × 4.6 heat-set inserts, 5 M3 × 6 screws, 28 AWG wire.
