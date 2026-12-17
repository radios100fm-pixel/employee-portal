"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/client";
import Icon from "@/components/Icon";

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
    <main className="min-h-screen flex items-center justify-center p-4 bg-gray-900">
      <div className="w-full max-w-sm bg-white rounded-3xl p-7">
        <div className="mx-auto mb-4 h-14 w-14 rounded-2xl bg-rose-600 text-white flex items-center justify-center">
          <Icon name="radio" className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-center mb-1">פורטל העובדים</h1>
        <p className="text-center text-slate-500 mb-6 text-sm">100FM · 91FM · 89.1FM</p>

        {step === "email" ? (
          <form onSubmit={sendCode} className="space-y-4">
            <label className="block">
              <span className="text-sm font-medium">כתובת מייל</span>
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
            <p className="text-sm text-slate-600">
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
            <button type="button" onClick={() => setStep("email")} className="w-full text-sm text-slate-500">
              החלפת כתובת מייל
            </button>
          </form>
        )}

        {error && <p className="mt-4 text-sm text-red-600 text-center">{error}</p>}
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
