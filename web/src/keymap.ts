// Shape of keymap.json - must match what firmware/code.py understands.

export type Action =
  | { type: "none"; label?: string }
  | { type: "media"; code: string; label?: string }
  | { type: "shortcut"; keys: string[]; label?: string }
  | { type: "sequence"; steps: string[][]; delay?: number; label?: string }
  | { type: "text"; text: string; label?: string };

// Keycap colours on the physical board (index order, top-left to bottom-right):
// a gray L down the left and along the bottom, orange top right, black elsewhere
export type CapColour = "gray" | "black" | "orange";
export const CAP_COLOURS: CapColour[] = ["gray", "black", "orange", "gray", "black", "black", "gray", "gray", "gray"];

export interface Keymap {
  name?: string;
  keys: Action[];
}

// adafruit_hid ConsumerControlCode names
export const MEDIA_CODES: { code: string; label: string }[] = [
  { code: "VOLUME_DECREMENT", label: "Volume down" },
  { code: "VOLUME_INCREMENT", label: "Volume up" },
  { code: "MUTE", label: "Mute" },
  { code: "PLAY_PAUSE", label: "Play / pause" },
  { code: "SCAN_NEXT_TRACK", label: "Next track" },
  { code: "SCAN_PREVIOUS_TRACK", label: "Previous track" },
  { code: "STOP", label: "Stop" },
  { code: "BRIGHTNESS_DECREMENT", label: "Brightness down" },
  { code: "BRIGHTNESS_INCREMENT", label: "Brightness up" },
];

export const MODIFIERS = ["COMMAND", "CONTROL", "OPTION", "SHIFT"] as const;
export const MODIFIER_LABELS: Record<string, string> = {
  COMMAND: "Cmd / Win",
  CONTROL: "Ctrl",
  OPTION: "Option / Alt",
  SHIFT: "Shift",
};

// adafruit_hid Keycode names for the main key of a shortcut
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const DIGITS = ["ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE"];
const FKEYS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`);
const OTHER = [
  "SPACEBAR", "ENTER", "ESCAPE", "TAB", "BACKSPACE", "DELETE",
  "UP_ARROW", "DOWN_ARROW", "LEFT_ARROW", "RIGHT_ARROW",
  "HOME", "END", "PAGE_UP", "PAGE_DOWN",
  "MINUS", "EQUALS", "LEFT_BRACKET", "RIGHT_BRACKET", "SEMICOLON", "QUOTE",
  "COMMA", "PERIOD", "FORWARD_SLASH", "BACKSLASH", "GRAVE_ACCENT",
];
export const MAIN_KEYS = [...LETTERS, ...DIGITS, ...FKEYS, ...OTHER];

export const KEY_LABELS: Record<string, string> = {
  ZERO: "0", ONE: "1", TWO: "2", THREE: "3", FOUR: "4",
  FIVE: "5", SIX: "6", SEVEN: "7", EIGHT: "8", NINE: "9",
  SPACEBAR: "Space", UP_ARROW: "↑", DOWN_ARROW: "↓", LEFT_ARROW: "←", RIGHT_ARROW: "→",
  FORWARD_SLASH: "/", BACKSLASH: "\\", GRAVE_ACCENT: "`", LEFT_BRACKET: "[", RIGHT_BRACKET: "]",
  MINUS: "-", EQUALS: "=", SEMICOLON: ";", QUOTE: "'", COMMA: ",", PERIOD: ".",
};

// Handy one-click presets (Mac shortcuts)
export const PRESETS: { name: string; action: Action }[] = [
  { name: "Copy", action: { type: "shortcut", keys: ["COMMAND", "C"] } },
  { name: "Paste", action: { type: "shortcut", keys: ["COMMAND", "V"] } },
  { name: "Undo", action: { type: "shortcut", keys: ["COMMAND", "Z"] } },
  { name: "Screenshot", action: { type: "shortcut", keys: ["COMMAND", "SHIFT", "FOUR"] } },
  { name: "Dictation", action: { type: "sequence", steps: [["CONTROL"], ["CONTROL"]] } },
  { name: "Spotlight", action: { type: "shortcut", keys: ["COMMAND", "SPACEBAR"] } },
  { name: "Lock screen", action: { type: "shortcut", keys: ["CONTROL", "COMMAND", "Q"] } },
];

export const DEFAULT_KEYMAP: Keymap = {
  name: "CubeBoard default",
  keys: [
    { label: "Vol down", type: "media", code: "VOLUME_DECREMENT" },
    { label: "Vol up", type: "media", code: "VOLUME_INCREMENT" },
    { label: "Dictation", type: "sequence", steps: [["CONTROL"], ["CONTROL"]] },
    { label: "Play/pause", type: "media", code: "PLAY_PAUSE" },
    { label: "Mute", type: "media", code: "MUTE" },
    { label: "Next track", type: "media", code: "SCAN_NEXT_TRACK" },
    { label: "Copy", type: "shortcut", keys: ["COMMAND", "C"] },
    { label: "Paste", type: "shortcut", keys: ["COMMAND", "V"] },
    { label: "Screenshot", type: "shortcut", keys: ["COMMAND", "SHIFT", "FOUR"] },
  ],
};

export function describe(a: Action): string {
  switch (a.type) {
    case "media":
      return MEDIA_CODES.find((m) => m.code === a.code)?.label ?? a.code;
    case "shortcut":
      return a.keys.map((k) => MODIFIER_LABELS[k] ?? KEY_LABELS[k] ?? k).join(" + ");
    case "sequence":
      return a.steps.map((s) => s.map((k) => MODIFIER_LABELS[k] ?? KEY_LABELS[k] ?? k).join("+")).join(", then ");
    case "text":
      return `Types "${a.text}"`;
    default:
      return "Does nothing";
  }
}

export function validate(data: unknown): Keymap {
  if (!data || typeof data !== "object" || !Array.isArray((data as Keymap).keys)) {
    throw new Error("keymap.json doesn't have a keys list");
  }
  const km = data as Keymap;
  if (km.keys.length !== 9) throw new Error(`keymap.json has ${km.keys.length} keys, expected 9`);
  return km;
}
