// Web Serial (Chrome / Edge desktop): talk to the board over its USB serial
// connection. Used for Party mode because it's instant; writing show.txt makes
// the board reload first, which takes about 1.5 s.

// Minimal types: Web Serial isn't in TypeScript's DOM library yet
interface SerialPortLike {
  getInfo(): { usbVendorId?: number; usbProductId?: number };
  open(opts: { baudRate: number }): Promise<void>;
  readonly writable: WritableStream<Uint8Array> | null;
}
interface SerialLike {
  getPorts(): Promise<SerialPortLike[]>;
  requestPort(opts?: { filters?: { usbVendorId: number }[] }): Promise<SerialPortLike>;
}

const RP2040_VENDOR = 0x2e8a; // Raspberry Pi: RP2040 boards, including the Waveshare RP2040-Zero

const serial = (): SerialLike | undefined => (navigator as unknown as { serial?: SerialLike }).serial;
export const serialSupported = () => !!serial();

let port: SerialPortLike | null = null;

async function openPort(ask: boolean): Promise<SerialPortLike | null> {
  const s = serial();
  if (!s) return null;
  if (port?.writable) return port;
  // a port the user picked before is available without asking again
  let p = (await s.getPorts()).find((x) => x.getInfo().usbVendorId === RP2040_VENDOR) ?? null;
  if (!p && ask) p = await s.requestPort({ filters: [{ usbVendorId: RP2040_VENDOR }] });
  if (!p) return null;
  if (!p.writable) await p.open({ baudRate: 115200 });
  port = p;
  return p;
}

/** Sends PARTY to the board. Returns false if serial isn't available, so the caller can fall back. */
export async function sendParty(): Promise<boolean> {
  try {
    const p = await openPort(true);
    if (!p?.writable) return false;
    const w = p.writable.getWriter();
    try {
      await w.write(new TextEncoder().encode("PARTY\n"));
    } finally {
      w.releaseLock();
    }
    return true;
  } catch (e) {
    // cancelled the picker, port busy (e.g. a serial monitor has it open) or unplugged
    console.warn("serial unavailable, falling back to show.txt:", e);
    port = null;
    return false;
  }
}
