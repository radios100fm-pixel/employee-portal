const COLORS = ["#f43f5e", "#f59e0b", "#10b981", "#3b82f6", "#a855f7", "#ec4899"];

/** A cheerful card for the employee's own birthday, with falling confetti (static when reduced motion is on). */
export default function BirthdayBanner({ firstName }: { firstName: string }) {
  const bits = Array.from({ length: 28 }, (_, i) => ({
    left: (i * 37) % 100,
    delay: ((i * 13) % 20) / 10,
    dur: 2.6 + ((i * 7) % 10) / 10,
    color: COLORS[i % COLORS.length],
    round: i % 3 === 0,
  }));
  return (
    <section className="relative overflow-hidden rounded-[20px] bg-gradient-to-l from-rose-500 to-amber-400 p-6 text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {bits.map((b, i) => (
          <span key={i} className={`confetti absolute -top-3 h-2.5 w-1.5 ${b.round ? "rounded-full w-2.5" : "rounded-sm"}`}
            style={{ left: `${b.left}%`, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s` }} />
        ))}
      </div>
      <div className="relative flex items-center gap-4">
        <svg viewBox="0 0 64 64" className="h-16 w-16 flex-none" aria-hidden="true">
          <rect x="10" y="30" width="44" height="24" rx="5" fill="#fff" />
          <rect x="10" y="38" width="44" height="5" fill="#fecdd3" />
          <rect x="16" y="20" width="4" height="10" rx="2" fill="#fde68a" />
          <rect x="30" y="18" width="4" height="12" rx="2" fill="#bfdbfe" />
          <rect x="44" y="20" width="4" height="10" rx="2" fill="#bbf7d0" />
          <path d="M18 14c2 2 2 4 0 5-2-1-2-3 0-5ZM32 11c2 2 2 4 0 5-2-1-2-3 0-5ZM46 14c2 2 2 4 0 5-2-1-2-3 0-5Z" fill="#fff7ed" />
        </svg>
        <div>
          <div className="text-2xl font-extrabold">יום הולדת שמח, {firstName}!</div>
          <div className="text-white/90">כל הצוות מאחל לך שנה מלאה בשמחה, בריאות והרבה מוזיקה טובה.</div>
        </div>
      </div>
    </section>
  );
}
