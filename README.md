# CubeBoard

A tiny 3×3 macropad: a 3D-printed case, nine MX-style switches, a Waveshare RP2040-Zero running CircuitPython, and a React web page for changing what the keys do.

**[Try the configurator →](https://ob-code.github.io/CubeBoard/)** · [Build write-up](https://www.mitch-obrien.com/#makingSection)

<p align="center"><img src="docs/images/spin.gif" alt="The CubeBoard turning a full circle in its 3D configurator: black case, gray and black keys, and an orange key" width="400"></p>

```
firmware/   CircuitPython files that go on the board's drive
web/        React configurator (edits keymap.json on the board)
hardware/   STL files for the case, base plate, USB keeper and keycaps (older designs in hardware/older/)
docs/       Images used in this README
```

## How it's put together

<p align="center"><img src="docs/images/exploded.png" alt="Exploded view: top case, USB keeper, RP2040-Zero and base plate" width="460"></p>

From top to bottom:

- **Top case:** the switch plate is built in (1.5 mm thick, 14 mm holes), so the switches snap straight in. It has a USB-C slot in the back wall.
- **USB keeper (orange):** a flat part that presses into the top case and comes down over the board's USB-C port, so the port lines up with the slot every time.
- **RP2040-Zero:** sits in a cradle on the base plate.
- **Base plate:** screws up into the case with four M3 screws and heat-set inserts.

### Case

<p align="center"><img src="docs/images/case-underside.png" alt="Underside of the case showing the four corner posts for heat-set inserts" width="420"></p>

The four corner posts hold M3 heat-set inserts. They stop 8 mm up, below the switches, so they don't get in the way of the wiring.

### Holding the board in place

<p align="center"><img src="docs/images/board-cradle.png" alt="The base plate with the RP2040-Zero sitting in its cradle" width="460"></p>

The board drops into a cradle on the base plate. A lip at the far end stops that end lifting when a cable is pushed in. Nothing on the base is near the USB end, which leaves the corner pads (5V, GND, 3V3 and 0) clear for wiring.

<p align="center"><img src="docs/images/usb-keeper.png" alt="The USB keeper pressed into the upside-down case, and on its own" width="420"></p>

The USB end is held by the **keeper**, which is located entirely by the top case and needs no fasteners:

- A full-width wing fits into the strip under the switch plate, between the top row of switches and the back wall. A small rib on each end grips the side walls, so the keeper stays in the case when it's upside down.
- An upside-down U hangs from the wing and fits over the USB-C port (0.3 mm each side), with lead-in chamfers to guide it on.
- The middle of the wing is relieved 0.4 mm below the plate and acts as a spring, giving a light press on the port.
- Its back face frames the port in the wall slot, so from outside you mostly just see the port.

**Assembly:** press the keeper into the upside-down case, put the board in the base plate's cradle, then lower the case straight down and screw the base on.

### Keycaps

<p align="center"><img src="docs/images/keycap-profiles.svg" alt="Side profiles of Cherry, OEM, SA, DSA and XDA keycaps, with DSA highlighted" width="560"></p>

The keycaps are a DSA-style profile: low and uniform, so any cap works in any position. The flat top prints cleanly top-down without supports.

<p align="center"><img src="docs/images/keycap-underside.png" alt="Underside of a keycap showing the cross-shaped MX socket" width="320"></p>

The MX socket is 1.4 × 4.1 mm. That size came from printing fit tests on a Bambu Lab printer, so you may need to adjust it slightly for yours.

## Wiring

<p align="center"><img src="docs/images/wiring.svg" alt="Underside wiring diagram: a black ground chain through every switch to GND, and a red wire from each switch to pads 0 to 8" width="640"></p>

- **Ground:** one black wire chains through one pin on every switch and ends at `GND`. Either strip a short gap at each pin, or use short links from switch to switch.
- **Keys:** each switch's other pin has its own red wire to `GP0`–`GP8`, laid out as seen from the **top** of the board:

```
GP0 GP1 GP2
GP3 GP4 GP5
GP6 GP7 GP8
```

- **No power wires:** the board is powered over USB, and the RP2040's internal pull-ups hold each pin high until its key connects it to ground.
- **Mirroring:** when you turn the case over to solder, everything is mirrored, as in the diagram. Label the switches before you flip it.

## Firmware

1. Install CircuitPython for the **Waveshare RP2040-Zero**: hold BOOT while plugging in, then drag the `.uf2` onto `RPI-RP2`.
2. Copy the `adafruit_hid` folder from the Adafruit CircuitPython library bundle (the version matching your CircuitPython) into `lib/` on the drive.
3. Copy everything in `firmware/` onto the drive: `code.py`, `keymap.json`, and optionally `boot.py`, which renames the drive to CUBEBOARD. Unplug and replug for the rename.

Key actions live in `keymap.json`. Saving it makes the board reload within a second or two.

### Libraries on the board

`adafruit_hid` is the only library you need to copy. The firmware uses these files from it:

| File | What it does |
| --- | --- |
| `keyboard` | Makes the board act as a USB keyboard and sends key presses and shortcuts. |
| `keycode` | Names for every key (`COMMAND`, `C`, `F5` and so on), as used in `keymap.json`. |
| `keyboard_layout_us` | Turns text into key presses for `"text"` actions (US layout). |
| `consumer_control` | Sends media keys, such as volume and play/pause. |
| `consumer_control_code` | Names for the media keys (`VOLUME_INCREMENT`, `MUTE` and so on). |

These come built into CircuitPython, so there's nothing to install:

| Module | What it does |
| --- | --- |
| `board` | Names for the RP2040-Zero's pins (`GP0` to `GP8`). |
| `keypad` | Watches the nine switches, with debouncing and the internal pull-ups. |
| `usb_hid` | The USB keyboard and media devices that `adafruit_hid` sends through. |
| `json` | Reads `keymap.json`. |
| `storage` | Used by `boot.py` to rename the drive. |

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

### Light show

While a board is connected, a **🎉 Party mode** button sits in the top right of the configurator. Pressing it sends `PARTY` to the board over its USB serial connection (Web Serial), which starts the show straight away. Chrome asks you to pick the board the first time. If serial isn't available, it falls back to writing a new token to `show.txt` on the drive. The board reloads, sees a token it hasn't played and runs a light show on the RP2040-Zero's built-in LED (GP16), using CircuitPython's built-in `neopixel_write`. It stores the last token it played in `microcontroller.nvm`, so the show doesn't repeat on later reloads.

The app counts down 3, 2, 1 while the LED flashes faster and faster, then the show starts.

**Easter egg:** hold the orange key (top right) for 3 seconds. The LED speeds up while you hold it, and the show starts at 3 seconds. Let go early and nothing happens. Because of this, the orange key's own action runs when you let go, not when you press it.

## Configurator

```bash
cd web
npm install
npm run dev
```

Open the local address it prints in **Chrome or Edge**, click **Connect** and pick the CUBEBOARD drive. Tap a key on the 3D board, choose what it does, then click **Write to board**. Undo, redo and reset to defaults are in the toolbar.

It uses the browser's File System Access API to read and write `keymap.json` directly on the drive. Nothing is uploaded anywhere. Safari, Firefox and phone browsers can't write to folders, so they can't save.

### Packages

| Package | What it does |
| --- | --- |
| `react`, `react-dom` | The page itself. |
| `three` | The 3D board. It loads after the rest of the page, and a flat board is shown if the device can't do 3D. |
| `vite` | Dev server and build. |
| `typescript` | Type checking. |
| Geist and Geist Mono | Fonts, loaded from Google Fonts. |

### Firmware backup

The site carries its own copy of `firmware/code.py` and `boot.py`, bundled in at build time. When you connect, it compares the board's `code.py` with that copy and warns if it's missing or different. **Install firmware** writes both files back to the board. It can't install `lib/adafruit_hid` (that comes from Adafruit's bundle), but it warns if it's missing.

### Hosting

It's live at **https://ob-code.github.io/CubeBoard/**. The workflow in `.github/workflows/pages.yml` rebuilds and publishes it whenever something in `web/` or `firmware/` changes on `main`. For a fork, go to Settings → Pages and set Source to **GitHub Actions**.

## Hardware

| File | Notes |
| --- | --- |
| `case_top.stl` | Case with built-in switch plate and four M3 insert posts. Print top-down. |
| `base_plate.stl` | 6 mm base: board cradle with a lip over the board's far end, and 5 mm-deep screw recesses so the screw heads sit inside. |
| `usb_keeper.stl` | Holds and frames the USB-C port; presses into the top case. Print flat, as oriented. |
| `keycap_dsa_mx.stl` | DSA-style keycap with a 1.4 × 4.1 mm MX socket. Print top-down, nine copies. |

**Parts:**
- Waveshare RP2040-Zero
- 9 MX-compatible switches
- 4 M3 × 5.7 × 4.6 heat-set inserts
- 4 M3 × 6 screws
- 28 AWG silicone wire, in red and black
- Optional: small rubber feet

## Older designs

The USB end of the board took four tries. The older parts are in `hardware/older/`, kept for reference. None of them are needed for the current build.

### 1. Screw-down strap with bezel

<p align="center"><img src="docs/images/older-screw-strap.png" alt="The screw-down USB strap from outside the case, fitted inside, and on its own" width="420"></p>

Files: `usb_strap_screw.stl`, `base_plate_screw_strap.stl`

- One end was a tongue in a slotted post on the base. The other end was a block with a heat-set insert, screwed from underneath with one M3 × 6 screw.
- A bezel was added later to frame the port in the wall slot.
- It used an extra insert and screw, so it was replaced with a snap fit.

### 2. Snap-in strap

<p align="center"><img src="docs/images/older-snap-strap.png" alt="The snap-in strap fitted, cut through the latch, and on its own" width="420"></p>

Files: `usb_strap_snap.stl`, `base_plate_snap_strap.stl`

- The screw end was replaced with a flexible arm and a wedge-shaped nub that clicked under a ledge in a pocket in the base.
- **Why it failed:** the bar ran across the full width of the board, over the GND and 0 pads at the USB end, so it couldn't fit over the soldered wires. The tongue also snapped.

### 3. Keeper without the wing

<p align="center"><img src="docs/images/older-keeper-no-wing.png" alt="The first USB keeper: a small flat part sitting on the port and reaching up to the switch plate" width="420"></p>

File: `usb_keeper_no_wing.stl`

- The first keeper was just the U over the port, with a spring bump on top that pressed against the switch plate.
- It held the port well once the case was closed, but it slid around while the case was being lowered on.
- Adding the full-width wing let the case locate it, which became the current design.

The base plate also lost the strap's post and pocket once the keeper took over, and the corner screw recesses were deepened (base 3 → 6 mm) so the screw heads sit inside.

