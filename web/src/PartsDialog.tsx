// The printable parts: pick one to turn it around in 3D, then download the STL.
// Lazy-loaded with three.js, so it costs nothing until the footer link is used.
import { useEffect, useRef, useState } from "react";
import { HARDWARE_URL, PARTS } from "./parts";
import { PartInfo, StlScene } from "./stlScene";

const mm = (n: number) => n.toFixed(1).replace(/\.0$/, "");

export default function PartsDialog({ webgl, onClose }: { webgl: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<StlScene | null>(null);
  const [active, setActive] = useState(0);
  const [info, setInfo] = useState<PartInfo | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">(webgl ? "loading" : "ready");

  useEffect(() => {
    // No close() in cleanup: it fires "close" -> onClose, which StrictMode's dev
    // double-mount would turn into an instant unmount. Unmounting removes it anyway.
    const d = dialogRef.current!;
    if (!d.open) d.showModal();
  }, []);

  useEffect(() => {
    if (!webgl) return;
    try {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      sceneRef.current = new StlScene(canvasRef.current!, reducedMotion);
    } catch (e) {
      console.warn("STL viewer failed:", e);
      setState("error");
    }
    return () => { sceneRef.current?.dispose(); sceneRef.current = null; };
  }, [webgl]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    setState("loading");
    scene.show(PARTS[active].url).then(
      (i) => { setInfo(i); setState("ready"); },
      (e) => { if (e?.name !== "AbortError") { console.warn("STL load failed:", e); setState("error"); } },
    );
  }, [active]);

  const part = PARTS[active];

  return (
    <dialog
      ref={dialogRef}
      className="parts-dialog panel"
      aria-labelledby="parts-title"
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) dialogRef.current?.close(); }}
    >
      <div className="panel-bar">
        <span className="lights" aria-hidden="true"><i /><i /><i /></span>
        <span className="panel-title" id="parts-title">hardware // parts.stl</span>
        <span className="panel-meta">{PARTS.length} FILES</span>
        <button className="parts-close" onClick={() => dialogRef.current?.close()} aria-label="Close">✕</button>
      </div>

      <div className="parts-body">
        <ul className="parts-list" role="listbox" aria-label="Parts">
          {PARTS.map((p, i) => (
            <li key={p.file}>
              <button
                role="option"
                aria-selected={i === active}
                className={`part ${i === active ? "sel" : ""}`}
                onClick={() => setActive(i)}
              >
                <span className="part-no">{String(i + 1).padStart(2, "0")}</span>
                <span className="part-text">
                  <span className="part-name">{p.name}{p.qty > 1 && <em> ×{p.qty}</em>}</span>
                  <span className="part-note">{p.note}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="parts-view">
          {webgl ? (
            <>
              <canvas ref={canvasRef} className="parts-canvas" aria-label={`3D view of ${part.name}. Drag to rotate, scroll or pinch to zoom.`} />
              {state === "loading" && <div className="parts-msg">LOADING {part.file.toUpperCase()} …</div>}
              {state === "error" && <div className="parts-msg err">COULDN'T SHOW THIS PART. YOU CAN STILL DOWNLOAD IT.</div>}
              {state === "ready" && info && (
                <div className="parts-hud" aria-live="polite">
                  <span>{mm(info.size[0])} × {mm(info.size[1])} × {mm(info.size[2])} MM</span>
                  <span>{info.triangles.toLocaleString()} TRIS</span>
                </div>
              )}
            </>
          ) : (
            <div className="parts-msg">3D PREVIEW NEEDS WEBGL. YOU CAN STILL DOWNLOAD THE FILES.</div>
          )}

          <div className="parts-actions">
            <a className="btn primary" href={part.url} download={part.file}>Download {part.file}</a>
            <a className="btn" href={HARDWARE_URL} target="_blank" rel="noreferrer">GitHub ↗</a>
          </div>
        </div>
      </div>
    </dialog>
  );
}
