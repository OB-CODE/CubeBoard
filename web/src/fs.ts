// File System Access API helpers (Chrome / Edge / Opera, desktop only).
import { Keymap, validate } from "./keymap";

declare global {
  interface Window {
    showDirectoryPicker?: (opts?: { mode?: "read" | "readwrite"; id?: string }) => Promise<FileSystemDirectoryHandle>;
  }
}

export const isSupported = () => typeof window.showDirectoryPicker === "function";

export async function pickDrive(): Promise<FileSystemDirectoryHandle> {
  if (!window.showDirectoryPicker) throw new Error("This browser can't open folders. Use Chrome or Edge.");
  return window.showDirectoryPicker({ mode: "readwrite", id: "cubeboard" });
}

export async function readKeymap(dir: FileSystemDirectoryHandle): Promise<Keymap | null> {
  try {
    const fh = await dir.getFileHandle("keymap.json");
    const text = await (await fh.getFile()).text();
    return validate(JSON.parse(text));
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotFoundError") return null;
    throw e;
  }
}

export async function writeKeymap(dir: FileSystemDirectoryHandle, km: Keymap): Promise<void> {
  const fh = await dir.getFileHandle("keymap.json", { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify(km, null, 2) + "\n");
  await w.close();
}

export async function looksLikeCircuitPython(dir: FileSystemDirectoryHandle): Promise<boolean> {
  for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) {
    if (name === "boot_out.txt" || name === "code.py") return true;
  }
  return false;
}

// Writes a fresh token to show.txt. The board reloads on the write, sees a token
// it hasn't played and runs its LED light show (see firmware/code.py).
export async function triggerShow(dir: FileSystemDirectoryHandle): Promise<void> {
  const fh = await dir.getFileHandle("show.txt", { create: true });
  const w = await fh.createWritable();
  await w.write(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}\n`);
  await w.close();
}

export async function readText(dir: FileSystemDirectoryHandle, name: string): Promise<string | null> {
  try {
    return await (await (await dir.getFileHandle(name)).getFile()).text();
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotFoundError") return null;
    throw e;
  }
}

export async function writeText(dir: FileSystemDirectoryHandle, name: string, text: string): Promise<void> {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
}

// adafruit_hid has to be copied from Adafruit's library bundle: we can only check for it
export async function hasHidLibrary(dir: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    const lib = await dir.getDirectoryHandle("lib");
    await lib.getDirectoryHandle("adafruit_hid");
    return true;
  } catch {
    return false;
  }
}
