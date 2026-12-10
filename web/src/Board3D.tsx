// Lazy-loaded so three.js arrives after the rest of the page is usable.
import { useEffect, useRef } from "react";
import { BoardScene, Telemetry } from "./scene";
import type { CapColour } from "./keymap";

export default function Board3D({ labels, colours, selected, onSelect, resetSignal }: {
  labels: string[];
  colours: CapColour[];
  selected: number;
  onSelect: (i: number) => void;
  resetSignal: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const telRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scene = new BoardScene(canvas, {
      colours,
      reducedMotion,
      onSelect: (i) => onSelectRef.current(i),
      onTelemetry: (t: Telemetry) => {
        if (!telRef.current) return;
        telRef.current.textContent =
          `AZ ${t.azimuth.toFixed(1).padStart(5, "0")}°  EL ${t.elevation.toFixed(1).padStart(5, " ")}°  R ${t.distance.toFixed(0).padStart(3, "0")}`;
      },
    });
    sceneRef.current = scene;
    // labels are drawn into canvases: redraw once Geist Mono has loaded
    document.fonts?.load('600 32px "Geist Mono"').then(() => scene.redrawLabels()).catch(() => {});
    return () => { scene.dispose(); sceneRef.current = null; };
    // colours never change for a given board
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { sceneRef.current?.setLabels(labels); }, [labels]);
  useEffect(() => { sceneRef.current?.setSelected(selected); }, [selected]);
  useEffect(() => { if (resetSignal) sceneRef.current?.resetView(); }, [resetSignal]);

  return (
    <>
      <canvas ref={canvasRef} className="board3d" aria-label="3D view of the CubeBoard. Drag to rotate, pinch or scroll to zoom, tap a key to edit it." />
      <div ref={telRef} className="hud-telemetry" aria-hidden="true">AZ ---.-°  EL --.-°  R ---</div>
    </>
  );
}
