// The board's firmware, bundled into the site straight from ../firmware so the
// configurator can reinstall it if it's deleted or out of date.
import codePy from "../../firmware/code.py?raw";
import bootPy from "../../firmware/boot.py?raw";

export const FIRMWARE_FILES: { name: string; text: string }[] = [
  { name: "code.py", text: codePy },
  { name: "boot.py", text: bootPy },
];

export const BUNDLE_URL = "https://circuitpython.org/libraries";

export type FirmwareState = "current" | "missing" | "different";

const norm = (t: string) => t.replace(/\r\n/g, "\n").trim();

export function compareFirmware(onBoard: string | null): FirmwareState {
  if (onBoard === null) return "missing";
  return norm(onBoard) === norm(codePy) ? "current" : "different";
}
