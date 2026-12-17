"use client";

import { useEffect, useRef, useState } from "react";

/** Draw-to-sign pad. Writes a PNG data URL into a hidden input called `name`. */
export default function SignaturePad({ name, initial }: { name: string; initial?: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [value, setValue] = useState(initial ?? "");
  const [editing, setEditing] = useState(!initial);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !editing) return;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#111827";
  }, [editing]);

  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  }
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = e.currentTarget.getContext("2d")!;
    const [x, y] = pos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext("2d")!;
    const [x, y] = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  function up() {
    if (!drawing.current) return;
    drawing.current = false;
    setValue(canvas.current!.toDataURL("image/png"));
  }
  function clear() {
    const c = canvas.current;
    if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setValue("");
  }

  return (
    <div>
      <input type="hidden" name={name} value={value} />
      {editing ? (
        <>
          <canvas
            ref={canvas}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            className="w-full h-28 rounded-2xl border-[1.5px] border-dashed border-gray-400 bg-gray-50 touch-none cursor-crosshair"
            aria-label="אזור חתימה"
          />
          <div className="flex justify-between text-sm mt-1">
            <span className="text-gray-500">חתמו עם האצבע או העכבר</span>
            <button type="button" onClick={clear} className="text-gray-600 hover:underline">ניקוי</button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="החתימה השמורה שלך" className="h-16" />
          <button type="button" onClick={() => { setValue(""); setEditing(true); }} className="text-sm text-gray-600 hover:underline">
            חתימה חדשה
          </button>
        </div>
      )}
    </div>
  );
}
