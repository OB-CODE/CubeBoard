// The printable parts, bundled straight from ../hardware so the site and the repo
// always ship the same STLs (like firmware.ts does for the .py files).
import caseTop from "../../hardware/case_top.stl?url";
import basePlate from "../../hardware/base_plate.stl?url";
import keycap from "../../hardware/keycap_dsa_mx.stl?url";
import usbKeeper from "../../hardware/usb_keeper.stl?url";

export type Part = { file: string; name: string; note: string; qty: number; url: string };

export const PARTS: Part[] = [
  { file: "case_top.stl", name: "Case top", note: "Shell and switch plate", qty: 1, url: caseTop },
  { file: "base_plate.stl", name: "Base plate", note: "Closes the bottom of the case", qty: 1, url: basePlate },
  { file: "keycap_dsa_mx.stl", name: "Keycap", note: "DSA profile, MX stem", qty: 9, url: keycap },
  { file: "usb_keeper.stl", name: "USB keeper", note: "Holds the USB-C port; presses into the case", qty: 1, url: usbKeeper },
];

export const HARDWARE_URL = "https://github.com/OB-CODE/CubeBoard/tree/main/hardware";
