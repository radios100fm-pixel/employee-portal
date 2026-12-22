"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";

/** Chrome's install event (Android). Not in TypeScript's DOM types. */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    /** Kept by the script in the root layout, because the event can fire before React loads. */
    installPrompt?: InstallPromptEvent | null;
  }
}

type Phone = "ios-safari" | "ios-other" | "android";

/** Which phone this is; null on computers and when already running as the installed app. */
function detectPhone(): Phone | null {
  const ua = navigator.userAgent;
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone) return null;
  if (/android/i.test(ua)) return "android";
  // iPads introduce themselves as a Mac, but only they have a touch screen.
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (!ios) return null;
  // Every real Safari says "Version/x Safari"; Chrome, Edge, Firefox and in-app browsers don't.
  return /version\/[\d.]+.*safari/i.test(ua) && !/crios|fxios|edgios|gsa\//i.test(ua) ? "ios-safari" : "ios-other";
}

const STEPS: Record<Phone, React.ReactNode[]> = {
  "ios-safari": [
    <>מקישים על כפתור <b>שיתוף</b> <ShareGlyph /> בסרגל של Safari. לא רואים אותו? מקישים קודם על <b>⋯</b> ואז על <b>שיתוף</b>.</>,
    <>גוללים ברשימה ומקישים על <b>הוספה למסך הבית</b>.</>,
    <>אם מופיעה האפשרות <b>פתיחה ביישום רשת</b>, משאירים אותה דלוקה, ומקישים על <b>הוסף</b>.</>,
  ],
  "ios-other": [
    <>מקישים על כפתור <b>שיתוף</b> <ShareGlyph /> בדפדפן.</>,
    <>גוללים ברשימה ומקישים על <b>הוספה למסך הבית</b>, ואז על <b>הוסף</b>.</>,
    <>האפשרות לא מופיעה? פותחים את <b dir="ltr">portal.100fm.co.il</b> ב-Safari ומנסים שוב משם.</>,
  ],
  android: [
    <>מקישים על תפריט הדפדפן (<b>⋮</b> או <b>☰</b>).</>,
    <>בוחרים <b>הוספה למסך הבית</b> או <b>התקנת האפליקציה</b>, ומאשרים.</>,
    <>האפשרות לא מופיעה? פותחים את <b dir="ltr">portal.100fm.co.il</b> ב-Chrome ומנסים שוב משם.</>,
  ],
};

function ShareGlyph() {
  return <Icon name="share" className="inline h-5 w-5 align-text-bottom text-blue-600" />;
}

/**
 * "Install on the phone" button, shown on phones only.
 * Android: opens the phone's own install window when the browser offers one.
 * iPhone: Apple doesn't let a site open that window, so the button shows the steps instead.
 */
export default function InstallApp() {
  const [phone, setPhone] = useState<Phone | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setPhone(detectPhone());
    const installed = () => setPhone(null);
    window.addEventListener("appinstalled", installed);
    return () => window.removeEventListener("appinstalled", installed);
  }, []);

  if (!phone) return null;

  async function install() {
    const event = window.installPrompt;
    if (!event) {
      dialog.current?.showModal();
      return;
    }
    window.installPrompt = null; // the browser allows each event to be used once
    try {
      await event.prompt();
    } catch {
      dialog.current?.showModal();
    }
  }

  return (
    <>
      <button type="button" onClick={install} className="login-install">
        <Icon name="install" />
        התקנה לנייד
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="install-title"
        className="install-sheet"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div className="p-6">
          <div className="flex items-center gap-3 mb-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" className="h-12 w-12 rounded-xl" />
            <div>
              <h2 id="install-title" className="text-lg font-bold leading-tight">התקנת הקונסולה בנייד</h2>
              <p className="text-sm text-slate-500">שלושה צעדים, והיא במסך הבית כמו אפליקציה</p>
            </div>
          </div>
          <ol className="space-y-4">
            {STEPS[phone].map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="h-7 w-7 flex-none rounded-full bg-rose-600 text-white text-sm font-bold flex items-center justify-center">{i + 1}</span>
                <span className="leading-7">{step}</span>
              </li>
            ))}
          </ol>
          {phone !== "android" && (
            <p className="mt-5 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
              בפתיחה הראשונה מהמסך הבית מתחברים פעם אחת עם קוד מהמייל.
            </p>
          )}
          <button type="button" onClick={() => dialog.current?.close()} className="btn-primary w-full mt-5">הבנתי</button>
        </div>
      </dialog>
    </>
  );
}
