"use client";

import { useRef, useState, type InputHTMLAttributes } from "react";

/** YYYY-MM-DD -> DD/MM/YYYY */
const show = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "");

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue"> & { value?: string; defaultValue?: string };

/**
 * A date field that always reads DD/MM/YYYY, whatever the browser's language.
 * The native date input (and its calendar) sits invisibly on top, so forms still post YYYY-MM-DD.
 */
export default function DateInput({ value, defaultValue, onChange, className = "", disabled, ...rest }: Props) {
  const [own, setOwn] = useState(defaultValue ?? "");
  const cur = value !== undefined ? value : own;
  const ref = useRef<HTMLInputElement>(null);
  return (
    <span className={`relative flex items-center justify-between gap-2 ${className} ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <span dir="ltr" className={cur ? "" : "text-gray-400"}>{show(cur) || "DD/MM/YYYY"}</span>
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 text-gray-500" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M8 3v3M16 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
      </svg>
      <input
        {...rest}
        ref={ref}
        type="date"
        disabled={disabled}
        value={cur}
        onChange={(e) => { setOwn(e.target.value); onChange?.(e); }}
        onClick={() => { try { ref.current?.showPicker(); } catch { /* older browsers open it themselves */ } }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
      />
    </span>
  );
}
