"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Full-screen looping studio video behind the login card.
 * Phones in portrait get the tall cut, everything else the wide one; only the chosen file is downloaded.
 * The poster image shows instantly, and is all that shows when the user prefers reduced motion or on save-data.
 */
export default function LoginBackground() {
  const ref = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [portrait, setPortrait] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(orientation: portrait) and (max-width: 820px)");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const pick = () => {
      setPortrait(mq.matches);
      if (!reduce && !saveData) setSrc(mq.matches ? "/media/login-studio-tall.mp4" : "/media/login-studio-wide.mp4");
    };
    pick();
    mq.addEventListener("change", pick);
    return () => mq.removeEventListener("change", pick);
  }, []);

  useEffect(() => {
    // iOS sometimes ignores autoPlay until play() is called explicitly.
    ref.current?.play().catch(() => {});
  }, [src]);

  return (
    <div className="login-bg" aria-hidden="true">
      <picture>
        <source media="(orientation: portrait) and (max-width: 820px)" srcSet="/media/login-studio-tall.jpg" />
        <img src="/media/login-studio-wide.jpg" alt="" className="login-bg-media" />
      </picture>
      {src && (
        <video
          key={src}
          ref={ref}
          className="login-bg-media login-bg-video"
          src={src}
          poster={portrait ? "/media/login-studio-tall.jpg" : "/media/login-studio-wide.jpg"}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          onPlaying={(e) => e.currentTarget.classList.add("is-playing")}
        />
      )}
      <div className="login-bg-shade" />
    </div>
  );
}
