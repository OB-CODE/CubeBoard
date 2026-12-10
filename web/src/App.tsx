import { Component, ReactNode, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import {
  Action, CAP_COLOURS, DEFAULT_KEYMAP, KEY_LABELS, Keymap, MAIN_KEYS, MEDIA_CODES,
  MODIFIERS, MODIFIER_LABELS, PRESETS, describe,
} from "./keymap";
import {
  hasHidLibrary, isSupported, looksLikeCircuitPython, pickDrive, readKeymap, readText, triggerShow, writeKeymap, writeText,
} from "./fs";
import { FIRMWARE_FILES, FirmwareState, compareFirmware } from "./firmware";
import { prepareSerial, sendParty } from "./serial";
import { PARTS } from "./parts";
const PARTS_COUNT = PARTS.length;

const Board3D = lazy(() => import("./Board3D"));
const PartsDialog = lazy(() => import("./PartsDialog"));

type Status = { kind: "info" | "ok" | "error"; text: string; id: number };

// Undo history: past states, the current one, and states undone (for redo)
type History = { past: Keymap[]; present: Keymap; future: Keymap[] };
const HISTORY_LIMIT = 100;
const COALESCE_MS = 1000; // typing in one field within this window is one undo step
// Party mode timelines, measured on the board (firmware/code.py). The board flashes
// faster and faster for 3 s (our 3-2-1), then the main show runs ~8.4 s.
// Over serial it starts within a few ms. Via show.txt it reloads first, starting ~1.5 s in.
type Count = "ready" | 3 | 2 | 1 | "go";
type Timeline = { steps: [number, Count | null][]; total: number };
const PARTY_SERIAL: Timeline = {
  steps: [[0, 3], [1000, 2], [2000, 1], [3000, "go"], [4600, null]],
  total: 11500,
};
const PARTY_FILE: Timeline = {
  steps: [[0, "ready"], [1500, 3], [2500, 2], [3500, 1], [4500, "go"], [6100, null]],
  total: 13000,
};

const freshDefaults = (): Keymap => structuredClone(DEFAULT_KEYMAP);
const same = (a: Keymap, b: Keymap) => JSON.stringify(a) === JSON.stringify(b);
const nn = (i: number) => String(i).padStart(2, "0");
const TYPE_TAG: Record<Action["type"], string> = { media: "MEDIA", shortcut: "COMBO", sequence: "SEQ", text: "TEXT", none: "NULL" };

// Edits that only change one key's label or typed text get merged while typing
function coalesceKey(index: number, prev: Action, next: Action): string | null {
  if (prev.type !== next.type) return null;
  const { label: pl, ...pr } = prev;
  const { label: nl, ...nr } = next;
  if (pl !== nl && JSON.stringify(pr) === JSON.stringify(nr)) return `label-${index}`;
  if (prev.type === "text" && next.type === "text" && pl === nl) return `text-${index}`;
  return null;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function App() {
  const [dir, setDir] = useState<FileSystemDirectoryHandle | null>(null);
  const [history, setHistory] = useState<History>(() => ({ past: [], present: freshDefaults(), future: [] }));
  const [saved, setSaved] = useState<Keymap | null>(() => freshDefaults()); // what's on the board
  const [selected, setSelected] = useState(0);
  const [status, setStatus] = useState<Status | null>(null);
  const [resetView, setResetView] = useState(0);
  const [webgl] = useState(hasWebGL);
  const [firmware, setFirmware] = useState<FirmwareState | null>(null);
  const [partying, setPartying] = useState(false);
  const [partsOpen, setPartsOpen] = useState(false);
  const [count, setCount] = useState<Count | null>(null);
  const partyTimers = useRef<number[]>([]);
  const partyBusy = useRef(false); // guards double clicks while the serial picker is open
  useEffect(() => () => partyTimers.current.forEach(clearTimeout), []);
  const lastEdit = useRef<{ key: string; at: number } | null>(null);

  const keymap = history.present;
  const dirty = !saved || !same(keymap, saved);
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;
  const atDefaults = same(keymap, DEFAULT_KEYMAP);
  const labels = useMemo(() => keymap.keys.map((a) => a.label || describe(a)), [keymap]);

  const say = (kind: Status["kind"], text: string) => setStatus({ kind, text, id: Date.now() });

  function commit(next: Keymap, mergeKey: string | null = null) {
    const now = Date.now();
    const merge = mergeKey !== null && lastEdit.current?.key === mergeKey && now - lastEdit.current.at < COALESCE_MS;
    lastEdit.current = mergeKey ? { key: mergeKey, at: now } : null;
    setHistory((h) => {
      if (same(h.present, next)) return h;
      const past = merge ? h.past : [...h.past, h.present].slice(-HISTORY_LIMIT);
      return { past, present: next, future: [] };
    });
  }

  function undo() {
    lastEdit.current = null;
    setHistory((h) => h.past.length === 0 ? h : {
      past: h.past.slice(0, -1),
      present: h.past[h.past.length - 1],
      future: [h.present, ...h.future],
    });
  }

  function redo() {
    lastEdit.current = null;
    setHistory((h) => h.future.length === 0 ? h : {
      past: [...h.past, h.present],
      present: h.future[0],
      future: h.future.slice(1),
    });
  }

  function resetAll() {
    if (atDefaults) return;
    commit(freshDefaults());
    say("info", "All keys reset to CubeBoard defaults. Press Undo to get your keys back.");
  }

  function resetKey() {
    commit({ ...keymap, keys: keymap.keys.map((k, i) => i === selected ? structuredClone(DEFAULT_KEYMAP.keys[i]) : k) });
  }

  // Cmd/Ctrl+Z to undo, Shift+Cmd/Ctrl+Z or Ctrl+Y to redo. Text fields keep their own undo.
  const handlers = useRef({ undo, redo });
  handlers.current = { undo, redo };
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== "checkbox")) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); handlers.current.undo(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); handlers.current.redo(); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function connect() {
    try {
      const handle = await pickDrive();
      if (!(await looksLikeCircuitPython(handle))) {
        say("error", `"${handle.name}" doesn't look like the CubeBoard drive. Pick the CUBEBOARD drive.`);
        return;
      }
      const [km, code, hid] = await Promise.all([readKeymap(handle), readText(handle, "code.py"), hasHidLibrary(handle)]);
      const fw = compareFirmware(code);
      setDir(handle);
      setFirmware(fw);
      setHistory({ past: [], present: km ?? freshDefaults(), future: [] });
      setSaved(km);
      lastEdit.current = null;
      if (fw === "missing") say("error", "There's no CubeBoard firmware on the board. Press Install firmware to put it back.");
      else if (fw === "different") say("info", "The board's code.py doesn't match this version, so key changes may not work. Press Install firmware to update it.");
      else if (!hid) say("error", "The board is missing lib/adafruit_hid. Copy it from Adafruit's CircuitPython library bundle (see the README).");
      else if (km) say("ok", `Loaded keymap.json from ${handle.name}`);
      else say("info", "No keymap.json on the board yet. Save to create one.");
      // ask for the serial port now, while we're still inside the Connect click, so Party mode is instant
      await prepareSerial();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // user cancelled the picker
      say("error", String(e instanceof Error ? e.message : e));
    }
  }

  async function save() {
    if (!dir) return;
    try {
      await writeKeymap(dir, keymap);
      setSaved(keymap);
      say("ok", "Saved. The board reloads in a second or two.");
    } catch (e) {
      say("error", `Couldn't save: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function installFirmware() {
    if (!dir) return;
    if (firmware === "different" && !window.confirm("Replace code.py on the board with the CubeBoard firmware? Any changes made to it on the board will be lost.")) return;
    try {
      for (const f of FIRMWARE_FILES) await writeText(dir, f.name, f.text);
      setFirmware("current");
      say("ok", dir.name.toUpperCase() === "CUBEBOARD"
        ? "Firmware installed. The board restarts in a second or two."
        : "Firmware installed. The board restarts in a second or two. Unplug and replug it once to rename the drive CUBEBOARD.");
    } catch (e) {
      say("error", `Couldn't install firmware: ${e instanceof Error ? e.message : e}`);
    }
  }

  async function party() {
    if (!dir || partyBusy.current) return;
    partyBusy.current = true;
    try {
      // serial is instant; if it's unavailable (picker cancelled, port busy) save show.txt instead
      const viaSerial = await sendParty();
      if (!viaSerial) await triggerShow(dir);
      const t = viaSerial ? PARTY_SERIAL : PARTY_FILE;
      setPartying(true); // only once the board has actually been told
      say("ok", "Party mode. Look at the board.");
      partyTimers.current.forEach(clearTimeout);
      partyTimers.current = [
        ...t.steps.map(([ms, c]) => window.setTimeout(() => setCount(c), ms)),
        window.setTimeout(() => { setPartying(false); partyBusy.current = false; }, t.total),
      ];
    } catch (e) {
      partyBusy.current = false;
      say("error", `Couldn't reach the board: ${e instanceof Error ? e.message : e}`);
    }
  }

  function updateKey(action: Action) {
    const keys = keymap.keys.slice();
    keys[selected] = action;
    commit({ ...keymap, keys }, coalesceKey(selected, keymap.keys[selected], action));
  }

  const current = keymap.keys[selected];
  const keyIsDefault = same({ keys: [current] }, { keys: [DEFAULT_KEYMAP.keys[selected]] });
  const prompt = status ?? {
    kind: "info" as const, id: 0,
    text: dir ? `Linked to ${dir.name}. Edit a key, then write it to the board.` : "Awaiting link. Press Connect and choose the CUBEBOARD drive.",
  };

  return (
    <>
      <div className="bg" aria-hidden="true">
        <div className="bg-grid" />
        <div className="bg-orb bg-orb-a" />
        <div className="bg-orb bg-orb-b" />
        <div className="bg-noise" />
        <div className="bg-scan" />
      </div>

      {count !== null && (
        <div className="countdown" aria-live="assertive">
          <span key={String(count)} className={`count count-${count}`}>
            {count === "ready" ? "Ready" : count === "go" ? "🎉" : count}
          </span>
        </div>
      )}

      <main>
        <header className="masthead">
          <div>
            <p className="kicker"><span className="kicker-bar" />Macropad configurator · 3×3 · RP2040 · v0.1</p>
            <h1>CUBEBOARD</h1>
            <p className="sub">Tap a key on the board, choose what it does, then write it to the board.</p>
          </div>
          <div className="mast-side">
            {dir && (
              <button className="btn party" onClick={party} disabled={partying} title="Make the board's light put on a show">
                <span aria-hidden="true">🎉</span> {partying ? "Partying…" : "Party mode"}
              </button>
            )}
            <button className="stl-card" onClick={() => setPartsOpen(true)} aria-haspopup="dialog">
              <svg className="stl-cube" viewBox="0 0 48 48" aria-hidden="true">
                <path d="M24 4 42 14v20L24 44 6 34V14Z" />
                <path d="M6 14l18 10 18-10M24 24v20" />
                <path className="stl-cube-top" d="M24 4 42 14 24 24 6 14Z" />
              </svg>
              <span className="stl-text">
                <span className="stl-kicker">Print your own</span>
                <span className="stl-title">STL viewer</span>
                <span className="stl-meta">{PARTS_COUNT} parts · view in 3D</span>
              </span>
              <span className="stl-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        </header>

        {!isSupported() && (
          <p className="term error">! This page needs Chrome or Edge on a computer. Safari and Firefox can't write to the board's drive.</p>
        )}

        <nav className="cmdbar" aria-label="Board actions">
          <button className="btn" onClick={connect}>
            <span className="btn-no">01</span>{dir ? `Linked · ${dir.name}` : "Connect"}
          </button>
          <button className={`btn primary ${dirty && dir ? "armed" : ""}`} onClick={save} disabled={!dir || !dirty}>
            <span className="btn-no">02</span>{dirty ? "Write to board" : "Synced"}
          </button>
          {dir && (
            <button
              className={`btn ${firmware !== "current" ? "warn" : ""}`}
              onClick={installFirmware}
              title="Copy the CubeBoard firmware (code.py and boot.py) onto the board"
            >
              <span className="btn-no">03</span>{firmware === "current" ? "Reinstall firmware" : "Install firmware"}
            </button>
          )}
          <span className="cmd-gap" />
          <button className="btn" onClick={undo} disabled={!canUndo} title="Undo (Cmd/Ctrl+Z)">
            ↶ Undo{canUndo && <sup>{history.past.length}</sup>}
          </button>
          <button className="btn" onClick={redo} disabled={!canRedo} title="Redo (Shift+Cmd/Ctrl+Z)">
            ↷ Redo{canRedo && <sup>{history.future.length}</sup>}
          </button>
          <button className="btn danger" onClick={resetAll} disabled={atDefaults} title="Put every key back to how the CubeBoard ships">
            ⟲ Reset to defaults
          </button>
        </nav>

        <p key={prompt.id} className={`term ${prompt.kind}`} role="status">
          <span className="term-prompt">{prompt.kind === "error" ? "!" : ">"}</span> {prompt.text}<span className="caret" />
        </p>

        <div className="deck">
          <section className="panel viewport">
            <PanelBar title="viewport // board.3d" meta={webgl ? "WEBGL" : "2D"} />
            <div className="viewport-body">
              {webgl ? (
                <Fallback fallback={<FlatBoard labels={labels} selected={selected} onSelect={setSelected} />}>
                  <Suspense fallback={<BootLog />}>
                    <Board3D labels={labels} colours={CAP_COLOURS} selected={selected} onSelect={setSelected} resetSignal={resetView} />
                  </Suspense>
                </Fallback>
              ) : (
                <FlatBoard labels={labels} selected={selected} onSelect={setSelected} />
              )}
              <div className="hud hud-tl" aria-hidden="true">
                <span>SEL</span> <b>K{nn(selected)}</b> <span className="hud-tag">{TYPE_TAG[current.type]}</span>
                <div className="hud-big">{labels[selected]}</div>
              </div>
              {webgl && <p className="hud-hint" aria-hidden="true">Drag to orbit · Pinch to zoom · Tap a key</p>}
              {webgl && <button className="hud-btn" onClick={() => setResetView((n) => n + 1)}>⌖ Recenter</button>}
              <MiniMap selected={selected} onSelect={setSelected} labels={labels} />
            </div>
          </section>

          <section className="panel editor" key={selected}>
            <PanelBar title={`key_${nn(selected)}.json`} meta={dirty ? "MODIFIED" : "SYNCED"} hot={dirty} />
            <div className="editor-body">
              <div className="editor-head">
                <h2><span className="h2-dim">KEY</span> {nn(selected)}</h2>
                <button className="chip" onClick={resetKey} disabled={keyIsDefault} title={`Default: ${DEFAULT_KEYMAP.keys[selected].label}`}>
                  ⟲ Reset key
                </button>
              </div>

              <label className="field">
                <span className="field-title"><b>01</b> Label</span>
                <input
                  value={current.label ?? ""}
                  placeholder={describe(current)}
                  onChange={(e) => updateKey({ ...current, label: e.target.value })}
                />
              </label>

              <label className="field">
                <span className="field-title"><b>02</b> Action</span>
                <select
                  value={current.type}
                  onChange={(e) => updateKey(blankAction(e.target.value as Action["type"], current.label))}
                >
                  <option value="media">Media key</option>
                  <option value="shortcut">Keyboard shortcut</option>
                  <option value="sequence">Sequence (presses one after another)</option>
                  <option value="text">Type some text</option>
                  <option value="none">Nothing</option>
                </select>
              </label>

              {current.type !== "none" && (
                <div className="field">
                  <span className="field-title"><b>03</b> Parameters</span>
                  <ActionEditor action={current} onChange={updateKey} />
                </div>
              )}

              <div className="field">
                <span className="field-title"><b>{current.type !== "none" ? "04" : "03"}</b> Presets</span>
                <div className="presets">
                  {PRESETS.map((p) => (
                    <button key={p.name} className="chip" onClick={() => updateKey({ ...p.action, label: p.name })}>
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>

              <p className="summary"><span className="summary-arrow">→</span> {describe(current)}</p>

              <details className="raw">
                <summary>Raw JSON</summary>
                <pre><JsonView value={current} /></pre>
              </details>
            </div>
          </section>
        </div>

        <footer className="foot">
          <span>CUBEBOARD // OPEN HARDWARE</span>
          <span className="foot-links">
            <a href="https://github.com/OB-CODE/CubeBoard" target="_blank" rel="noreferrer">SOURCE ↗</a>
          </span>
          <span>9 KEYS · GP0–GP8 · CIRCUITPYTHON</span>
          <span>{history.past.length} EDITS IN HISTORY</span>
        </footer>

        {partsOpen && (
          <Suspense fallback={null}>
            <PartsDialog webgl={webgl} onClose={() => setPartsOpen(false)} />
          </Suspense>
        )}
      </main>
    </>
  );
}

function PanelBar({ title, meta, hot = false }: { title: string; meta?: string; hot?: boolean }) {
  return (
    <div className="panel-bar">
      <span className="panel-title">{title}</span>
      {meta && <span className={`panel-meta ${hot ? "hot" : ""}`}>{meta}</span>}
      <span className="grip" aria-hidden="true">⠿</span>
    </div>
  );
}

function MiniMap({ selected, onSelect, labels }: { selected: number; onSelect: (i: number) => void; labels: string[] }) {
  return (
    <div className="minimap" role="group" aria-label="Choose a key">
      {CAP_COLOURS.map((c, i) => (
        <button
          key={i}
          className={`mm ${c} ${i === selected ? "sel" : ""}`}
          onClick={() => onSelect(i)}
          aria-pressed={i === selected}
          aria-label={`Key ${i}: ${labels[i]}`}
        >{nn(i)}</button>
      ))}
    </div>
  );
}

function FlatBoard({ labels, selected, onSelect }: { labels: string[]; selected: number; onSelect: (i: number) => void }) {
  return (
    <div className="flat-wrap">
      <div className="grid" role="grid" aria-label="CubeBoard keys">
        {labels.map((l, i) => (
          <button
            key={i}
            className={`cap ${CAP_COLOURS[i]} ${i === selected ? "selected" : ""}`}
            onClick={() => onSelect(i)}
            aria-pressed={i === selected}
          >
            <span className="cap-label">{l}</span>
            <span className="cap-num">{nn(i)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const BOOT_LINES = ["init viewport", "load three.js", "mesh case 65×65×17", "mesh caps ×9", "link renderer"];
function BootLog() {
  return (
    <div className="boot" aria-label="Loading 3D view">
      {BOOT_LINES.map((l, i) => (
        <div key={l} style={{ animationDelay: `${i * 0.12}s` }}>[{nn(i)}] {l} <span className="boot-ok">…</span></div>
      ))}
    </div>
  );
}

// If the 3D chunk or WebGL fails, show the flat board instead
class Fallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.warn("3D view failed, using flat board:", e); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function JsonView({ value }: { value: unknown }) {
  const json = JSON.stringify(value, null, 2);
  const parts = json.split(/("(?:\\.|[^"\\])*"(?:\s*:)?|\b\d+\b)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (!p) return null;
        if (p.startsWith('"')) return <span key={i} className={p.trimEnd().endsWith(":") ? "j-key" : "j-str"}>{p}</span>;
        if (/^\d+$/.test(p)) return <span key={i} className="j-num">{p}</span>;
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

function blankAction(type: Action["type"], label?: string): Action {
  switch (type) {
    case "media": return { type, code: "PLAY_PAUSE", label };
    case "shortcut": return { type, keys: ["COMMAND", "C"], label };
    case "sequence": return { type, steps: [["CONTROL"], ["CONTROL"]], label };
    case "text": return { type, text: "", label };
    default: return { type: "none", label };
  }
}

function ActionEditor({ action, onChange }: { action: Action; onChange: (a: Action) => void }) {
  if (action.type === "media") {
    return (
      <select value={action.code} onChange={(e) => onChange({ ...action, code: e.target.value })} aria-label="Media key">
        {MEDIA_CODES.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
      </select>
    );
  }
  if (action.type === "shortcut") {
    return <ComboEditor keys={action.keys} onChange={(keys) => onChange({ ...action, keys })} />;
  }
  if (action.type === "sequence") {
    return (
      <div className="steps">
        {action.steps.map((step, i) => (
          <div key={i} className="step">
            <span className="step-num">{nn(i + 1)}</span>
            <ComboEditor
              keys={step}
              allowModifierOnly
              onChange={(keys) => {
                const steps = action.steps.slice();
                steps[i] = keys;
                onChange({ ...action, steps });
              }}
            />
            <button
              className="chip"
              aria-label={`Remove step ${i + 1}`}
              onClick={() => onChange({ ...action, steps: action.steps.filter((_, j) => j !== i) })}
              disabled={action.steps.length === 1}
            >✕</button>
          </div>
        ))}
        <button className="chip" onClick={() => onChange({ ...action, steps: [...action.steps, ["A"]] })}>+ Add step</button>
      </div>
    );
  }
  if (action.type === "text") {
    return (
      <>
        <input value={action.text} onChange={(e) => onChange({ ...action, text: e.target.value })} aria-label="Text to type" placeholder="Text to type" />
        <small>Letters, numbers and common symbols (US layout).</small>
      </>
    );
  }
  return null;
}

function ComboEditor({ keys, onChange, allowModifierOnly = false }: {
  keys: string[];
  onChange: (keys: string[]) => void;
  allowModifierOnly?: boolean;
}) {
  const mods = keys.filter((k) => (MODIFIERS as readonly string[]).includes(k));
  const main = keys.find((k) => !(MODIFIERS as readonly string[]).includes(k)) ?? "";

  function set(nextMods: string[], nextMain: string) {
    const ordered = MODIFIERS.filter((m) => nextMods.includes(m));
    onChange(nextMain ? [...ordered, nextMain] : ordered);
  }

  return (
    <div className="combo">
      {MODIFIERS.map((m) => (
        <label key={m} className="check">
          <input
            type="checkbox"
            checked={mods.includes(m)}
            onChange={(e) => set(e.target.checked ? [...mods, m] : mods.filter((x) => x !== m), main)}
          />
          {MODIFIER_LABELS[m]}
        </label>
      ))}
      <select value={main} onChange={(e) => set(mods, e.target.value)} aria-label="Key">
        {allowModifierOnly && <option value="">(modifier only)</option>}
        {MAIN_KEYS.map((k) => <option key={k} value={k}>{KEY_LABELS[k] ?? k.replace(/_/g, " ").toLowerCase()}</option>)}
      </select>
    </div>
  );
}
