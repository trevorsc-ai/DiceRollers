"use client";

interface MalortCelebrationProps {
  active: boolean;
  /** Rebrands the splash to a lump of coal while Ugly Sweater Party is on. */
  festive?: boolean;
}

const BOTTLES = Array.from({ length: 8 }, (_, i) => ({
  id: i,
  left: 5 + (i * (90 / 7)),
  delay: i * 80,
}));

export default function MalortCelebration({ active, festive = false }: MalortCelebrationProps) {
  if (!active) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-30 overflow-hidden">
      {BOTTLES.map((b) => (
        <div
          key={b.id}
          className={`absolute bottom-0 flex flex-col items-center ${festive ? "holiday-rise" : "animate-rise"}`}
          style={{
            left: `${b.left}%`,
            animationDelay: `${b.delay}ms`,
            filter: festive ? "drop-shadow(0 0 10px rgba(123,224,168,0.45))" : "drop-shadow(0 0 12px #00FF88)",
          }}
        >
          {festive ? (
            <span
              className="coal-lump holiday-wobble"
              style={{ animationDelay: `${b.delay + 400}ms` }}
            />
          ) : (
            <span
              className="text-5xl animate-wobble inline-block"
              style={{ animationDelay: `${b.delay + 400}ms` }}
            >
              🍾
            </span>
          )}
        </div>
      ))}

      <div className="absolute inset-0 flex items-center justify-center">
        <div className={`${festive ? "holiday-pop" : "animate-scale-in"} text-center px-4`}>
          {festive ? (
            <>
              <p className="font-display text-4xl sm:text-5xl tracking-[0.12em] text-[#7BE0A8] sweater-coal-title">
                LUMP OF COAL
              </p>
              <p className="text-[#E7D5C6] text-sm mt-2 tracking-[0.14em] uppercase">
                Santa saw what you rolled.
              </p>
            </>
          ) : (
            <>
              <p
                className="font-display text-5xl sm:text-6xl tracking-widest"
                style={{ color: "#00FF88", textShadow: "0 0 20px #00FF88, 0 0 40px #00FF88" }}
              >
                MALORT!
              </p>
              <p className="text-neon-green text-sm mt-2 tracking-widest uppercase animate-pulse">
                You asked for it.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
