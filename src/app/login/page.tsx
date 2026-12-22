"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/client";
import InstallApp from "./InstallApp";
import LoginBackground from "./LoginBackground";

const STATIONS = [
  { id: "100fm", name: "רדיוס 100FM", ring: "#facc15" },
  { id: "91fm", name: "91FM לב המדינה", ring: "#3b82f6" },
  { id: "891fm", name: "89.1FM", ring: "#a855f7" },
];

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get("error") === "inactive" ? "המשתמש אינו פעיל. פנו למנהל המערכת." : "");

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: false }, // only employees added by the admin can log in
    });
    setBusy(false);
    if (error) {
      setError("לא הצלחנו לשלוח קוד. ודאו שזו כתובת המייל שרשומה אצלנו.");
      return;
    }
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.trim(),
      type: "email",
    });
    setBusy(false);
    if (error) {
      setError("הקוד שגוי או שפג תוקפו. נסו שוב.");
      return;
    }
    router.replace(params.get("next") || "/");
    router.refresh();
  }

  return (
    <main className="login-page relative min-h-[100svh] flex flex-col items-center justify-center px-4 py-8 text-white">
      <LoginBackground />
      <div className="relative z-10 w-full max-w-sm">
        <div className="flex items-center justify-center gap-4 sm:gap-6 mb-6">
          {STATIONS.map((s, i) => (
            <div key={s.id} className="login-logo" style={{ "--ring": s.ring, animationDelay: `${i * 120}ms` } as React.CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/logos/${s.id}.png`} alt={s.name} />
            </div>
          ))}
        </div>

        <div className="login-card rounded-3xl p-6 sm:p-7">
          <div className="flex items-center justify-center gap-2 mb-1">
            <span className="on-air-dot" aria-hidden="true" />
            <span className="text-xs font-semibold tracking-widest text-rose-200">ON AIR</span>
          </div>
          <h1 className="text-2xl font-bold text-center mb-1">הקונסולה</h1>
          <p className="text-center text-white/70 mb-6 text-sm">100FM · 91FM · 89.1FM</p>

          {step === "email" ? (
            <form onSubmit={sendCode} className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-white/90">כתובת מייל</span>
                <input
                  type="email"
                  required
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input mt-1"
                  placeholder="name@100fm.co.il"
                />
              </label>
              <button disabled={busy} className="btn-primary w-full">
                {busy ? "שולח..." : "שלחו לי קוד כניסה"}
              </button>
            </form>
          ) : (
            <form onSubmit={verify} className="space-y-4">
              <p className="text-sm text-white/80">
                שלחנו קוד בן 6 ספרות אל <span dir="ltr" className="font-medium">{email}</span>
              </p>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                dir="ltr"
                maxLength={8}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="input text-center text-2xl tracking-[0.5em]"
                placeholder="••••••"
              />
              <button disabled={busy} className="btn-primary w-full">
                {busy ? "בודק..." : "כניסה"}
              </button>
              <button type="button" onClick={() => setStep("email")} className="w-full text-sm text-white/70 hover:text-white">
                החלפת כתובת מייל
              </button>
            </form>
          )}

          {error && <p className="mt-4 text-sm text-rose-200 text-center">{error}</p>}
        </div>

        <InstallApp />
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
