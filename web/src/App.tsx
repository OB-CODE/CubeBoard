import { useState } from "react";
import {
  Action, DEFAULT_KEYMAP, KEY_LABELS, Keymap, MAIN_KEYS, MEDIA_CODES,
  MODIFIERS, MODIFIER_LABELS, PRESETS, describe,
} from "./keymap";
import { isSupported, looksLikeCircuitPython, pickDrive, readKeymap, writeKeymap } from "./fs";

// Keycap colours on the physical board: gray L, orange top right, black elsewhere
const CAP_COLOURS = ["gray", "black", "orange", "gray", "black", "black", "gray", "gray", "gray"];

type Status = { kind: "info" | "ok" | "error"; text: string } | null;

export default function App() {
  const [dir, setDir] = useState<FileSystemDirectoryHandle | null>(null);
  const [keymap, setKeymap] = useState<Keymap>(DEFAULT_KEYMAP);
  const [selected, setSelected] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  async function connect() {
    try {
      const handle = await pickDrive();
      if (!(await looksLikeCircuitPython(handle))) {
        setStatus({ kind: "error", text: `"${handle.name}" doesn't look like the CubeBoard drive. Pick the CUBEBOARD drive.` });
        return;
      }
      const km = await readKeymap(handle);
      setDir(handle);
      setKeymap(km ?? DEFAULT_KEYMAP);
      setDirty(!km);
      setStatus(km
        ? { kind: "ok", text: `Loaded keymap.json from ${handle.name}` }
        : { kind: "info", text: "No keymap.json on the board yet. Save to create one." });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // user cancelled the picker
      setStatus({ kind: "error", text: String(e instanceof Error ? e.message : e) });
    }
  }

  async function save() {
    if (!dir) return;
    try {
      await writeKeymap(dir, keymap);
      setDirty(false);
      setStatus({ kind: "ok", text: "Saved. The board reloads in a second or two." });
    } catch (e) {
      setStatus({ kind: "error", text: `Couldn't save: ${e instanceof Error ? e.message : e}` });
    }
  }

  function updateKey(action: Action) {
    const keys = keymap.keys.slice();
    keys[selected] = action;
    setKeymap({ ...keymap, keys });
    setDirty(true);
  }

  const current = keymap.keys[selected];

  return (
    <main>
      <header>
        <h1>CubeBoard</h1>
        <p className="sub">Click a key, choose what it does, then save to the board.</p>
      </header>

      {!isSupported() && (
        <p className="status error">This page needs Chrome or Edge on a computer. Safari and Firefox can't write to the board's drive.</p>
      )}

      <div className="toolbar">
        <button onClick={connect}>{dir ? `Connected: ${dir.name}` : "Connect CubeBoard"}</button>
        <button className="primary" onClick={save} disabled={!dir || !dirty}>
          {dirty ? "Save to board" : "Saved"}
        </button>
      </div>
      {status && <p className={`status ${status.kind}`}>{status.text}</p>}

      <div className="layout">
        <div className="grid" role="grid" aria-label="CubeBoard keys">
          {keymap.keys.map((a, i) => (
            <button
              key={i}
              className={`cap ${CAP_COLOURS[i]} ${i === selected ? "selected" : ""}`}
              onClick={() => setSelected(i)}
              aria-pressed={i === selected}
            >
              <span className="cap-label">{a.label || describe(a)}</span>
              <span className="cap-num">{i}</span>
            </button>
          ))}
        </div>

        <section className="editor">
          <h2>Key {selected}</h2>
          <label>
            Label
            <input
              value={current.label ?? ""}
              placeholder={describe(current)}
              onChange={(e) => updateKey({ ...current, label: e.target.value })}
            />
          </label>

          <label>
            Action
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

          <ActionEditor action={current} onChange={updateKey} />

          <div className="presets">
            <span>Presets:</span>
            {PRESETS.map((p) => (
              <button key={p.name} className="chip" onClick={() => updateKey({ ...p.action, label: p.name })}>
                {p.name}
              </button>
            ))}
          </div>

          <p className="summary">{describe(current)}</p>
        </section>
      </div>
    </main>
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
      <label>
        Media key
        <select value={action.code} onChange={(e) => onChange({ ...action, code: e.target.value })}>
          {MEDIA_CODES.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
        </select>
      </label>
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
            <span className="step-num">{i + 1}</span>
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
      <label>
        Text to type
        <input value={action.text} onChange={(e) => onChange({ ...action, text: e.target.value })} />
        <small>Letters, numbers and common symbols (US layout).</small>
      </label>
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
