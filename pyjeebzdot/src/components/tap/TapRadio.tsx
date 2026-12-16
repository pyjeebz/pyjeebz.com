import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { MLSSignature } from "../MLSSignature";
import { Static } from "./Static";
import { sound } from "../../lib/sound";
import {
  inkPath,
  inkViewBox,
  LIMITS,
  PAD,
  type Point,
  type Signature,
  type Stroke,
} from "../../lib/guestbook";
import type { Tap } from "../../lib/tap";

// The NFC card's landing page (pages/t.astro), as a radio tuning in. The
// screen opens on static; the bytes the card's chip actually sent scroll
// past, with its serial number and tap counter lit up; then the counter
// locks in like a station, with my signature drawn in the corner like a
// call sign. A fresh tap can then sign the guestbook wall right there, on
// the static, with no account: the tap is the pass (lib/tap.ts). A
// forwarded link never fully locks.
//
// Tapping anywhere during the intro skips to the lock. Reduced motion skips
// the intro altogether and keeps the static still.

type Phase = "search" | "read" | "lock" | "sign" | "sent";

const INK = "#fafafa";
const PAGE = "#0b0b0c";
const TUNED_KEY = "pyjeebz:tuned";

const LOCKED = new Set<Tap["status"]>(["fresh", "yours", "offline"]);

const ERRORS: Record<string, string> = {
  invalid: "That didn’t come through as a signature. Give it another go?",
  signin: "This tap’s pass ran out. Hold your phone to the card again.",
  used: "This tap’s already on the wall. Tap the card again to sign again.",
  limited: "A few signatures from here already. Come back in a bit.",
  offline: "The wall isn’t picking up right now. Try again later.",
};

const ordinal = (n: number) => {
  const suffix = { one: "st", two: "nd", few: "rd", other: "th" } as const;
  const rule = new Intl.PluralRules("en-US", { type: "ordinal" }).select(n);
  return `${n}${suffix[rule as keyof typeof suffix] ?? "th"}`;
};

const ago = (iso: string | null) => {
  if (!iso) return "earlier";
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["second", 60],
    ["minute", 60],
    ["hour", 24],
    ["day", 7],
    ["week", 4.35],
    ["month", 12],
  ];
  let value = seconds;
  for (const [unit, size] of steps) {
    if (Math.abs(value) < size) return format.format(Math.round(value), unit);
    value /= size;
  }
  return format.format(Math.round(value), "year");
};

// The NDEF message the card hands a phone, rebuilt from the link it led to:
// a TLV (03, length), one short URI record (D1 01 <length> 55), the
// "https://" prefix code (04), the rest of the link in ASCII, and the end
// mark (FE). The chip's mirrors write the serial number and counter straight
// into those ASCII bytes.
function ndefBytes(href: string) {
  const rest = href.replace(/^https?:\/\//, "");
  const payload = [0x04, ...new TextEncoder().encode(rest)];
  const record = [0xd1, 0x01, payload.length, 0x55, ...payload];
  const bytes = [0x03, record.length, ...record, 0xfe];
  // Where the mirrored "<UID>x<count>" starts, as a byte offset.
  const at = rest.search(/[0-9A-F]{14}x[0-9A-F]{6}/i);
  return { bytes, mirror: at < 0 ? -1 : 7 + at };
}

export function TapRadio({ tap }: { tap: Tap }) {
  const [phase, setPhase] = useState<Phase>("search");
  const [signed, setSigned] = useState<Signature | null>(null);
  const [leaving, setLeaving] = useState(false);
  const still = useRef(false);

  const locked = LOCKED.has(tap.status);
  const hasTap = tap.counter !== null;
  const canSign =
    (tap.status === "fresh" || tap.status === "yours") &&
    tap.met &&
    tap.signedId === null;

  // The intro, on a timer, unless motion is reduced.
  useEffect(() => {
    still.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", PAGE);
    if (still.current) {
      setPhase("lock");
      return;
    }
    const timers = hasTap
      ? [
          window.setTimeout(() => setPhase("read"), 350),
          window.setTimeout(() => setPhase("lock"), 1450),
        ]
      : [window.setTimeout(() => setPhase("lock"), 600)];
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [hasTap]);

  const level =
    phase === "search"
      ? 0.6
      : phase === "read"
        ? 0.3
        : phase === "sign"
          ? 0.4
          : locked || phase === "sent"
            ? 0.14
            : 0.34;

  // The /writings hiss follows the static, if sound is on.
  useEffect(() => {
    sound.staticLevel(level);
  }, [level]);
  useEffect(() => () => sound.staticLevel(0), []);

  const skip = () => {
    if (phase === "search" || phase === "read") setPhase("lock");
  };

  // Out to the homepage: the page wipes down over the static, then goes.
  const tuneIn = () => {
    if (locked && tap.counter !== null) {
      try {
        sessionStorage.setItem(TUNED_KEY, String(tap.counter));
      } catch {}
    }
    sound.staticLevel(0);
    if (still.current) location.assign("/");
    else setLeaving(true);
  };

  const status: { text: string; tone: string } =
    phase === "search"
      ? { text: "SEARCHING", tone: "text-[#a1a1aa]" }
      : phase === "read"
        ? { text: "READING", tone: "text-[#a1a1aa]" }
        : phase === "sign"
          ? { text: "● ON AIR", tone: "text-[#f87171]" }
          : phase === "sent"
            ? { text: "RECEIVED", tone: "text-[#4ade80]" }
            : {
                fresh: { text: "LOCKED · FRESH", tone: "text-[#4ade80]" },
                yours: { text: "LOCKED · YOURS", tone: "text-[#4ade80]" },
                offline: { text: "LOCKED", tone: "text-[#a1a1aa]" },
                replay: { text: "REPLAY", tone: "text-[#fbbf24]" },
                stranger: { text: "UNKNOWN CARD", tone: "text-[#fbbf24]" },
                none: { text: "NO SIGNAL", tone: "text-[#a1a1aa]" },
              }[tap.status];

  return (
    <div
      onPointerDown={skip}
      // The text shadow is a dark glow that keeps type legible over static.
      className="fixed inset-0 overflow-hidden bg-[#0b0b0c] text-[#fafafa] [color-scheme:dark] [text-shadow:0_0_14px_#0b0b0c,0_0_4px_#0b0b0c]"
    >
      <Static level={level} />

      <div className="relative mx-auto flex h-full max-w-md flex-col px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <header className="flex justify-between font-mono text-[11px] tracking-[0.14em] text-[#a1a1aa]">
          <span>PYJEEBZ.COM</span>
          <span>13.56 MHz</span>
        </header>

        <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto py-6">
          <AnimatePresence mode="wait">
            {phase === "read" ? (
              <motion.div
                key="read"
                exit={{ opacity: 0, y: -12, transition: { duration: 0.18 } }}
              >
                <ByteDump />
              </motion.div>
            ) : phase === "lock" ? (
              <motion.div
                key="lock"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
              >
                <Lock
                  tap={tap}
                  canSign={canSign}
                  onSign={() => setPhase("sign")}
                  onTuneIn={tuneIn}
                />
              </motion.div>
            ) : phase === "sign" ? (
              <motion.div
                key="sign"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                // Transmitted: the whole pad lifts away up the screen.
                exit={{
                  opacity: 0,
                  y: -120,
                  scale: 0.94,
                  filter: "blur(6px)",
                  transition: { duration: 0.4, ease: [0.4, 0, 1, 1] },
                }}
              >
                <SignOnStatic
                  counter={tap.counter}
                  onBack={() => setPhase("lock")}
                  onSigned={(signature) => {
                    setSigned(signature);
                    setPhase("sent");
                  }}
                />
              </motion.div>
            ) : phase === "sent" && signed ? (
              <motion.div
                key="sent"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
              >
                <Received
                  signature={signed}
                  counter={tap.counter}
                  onTuneIn={tuneIn}
                />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        <footer className="flex min-h-10 items-end justify-between gap-4">
          <p
            role="status"
            className={`font-mono text-[11px] tracking-[0.14em] ${status.tone}`}
          >
            {status.text}
          </p>
          {/* The call sign: my signature, drawn on as the card's read. */}
          {phase !== "search" ? <MLSSignature ink={INK} size={52} /> : null}
        </footer>
      </div>

      {leaving ? (
        <motion.div
          aria-hidden="true"
          className="fixed inset-0 z-10 bg-(--color-page)"
          initial={{ clipPath: "inset(0 0 100% 0)" }}
          animate={{ clipPath: "inset(0 0 0% 0)" }}
          transition={{ duration: 0.45, ease: [0.65, 0, 0.35, 1] }}
          onAnimationComplete={() => location.assign("/")}
        />
      ) : null}
    </div>
  );
}

// The card's bytes scrolling up, eight to a row, as a hex dump with ASCII
// alongside. The serial number lights up blue and the counter white.
function ByteDump() {
  const [dump, setDump] = useState<ReturnType<typeof ndefBytes> | null>(null);
  useEffect(() => setDump(ndefBytes(location.href)), []);
  if (!dump) return null;

  const { bytes, mirror } = dump;
  const tone = (i: number) => {
    if (mirror < 0 || i < mirror)
      return i < 7 ? "text-[#71717a]" : "text-[#a1a1aa]";
    if (i < mirror + 14) return "text-[#6b9bff]";
    if (i === mirror + 14) return "text-[#71717a]";
    if (i < mirror + 21) return "text-[#fafafa]";
    return "text-[#71717a]";
  };
  const rows: number[][] = [];
  for (let i = 0; i < bytes.length; i += 8) {
    rows.push(
      Array.from({ length: Math.min(8, bytes.length - i) }, (_, k) => i + k),
    );
  }

  return (
    <pre
      aria-label="The bytes read from the card"
      className="font-mono text-xs leading-[22px] sm:text-[13px] sm:leading-[24px]"
    >
      {rows.map((row, r) => (
        <motion.div
          key={r}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: r * 0.11, duration: 0.18 }}
        >
          {row.map((i) => (
            <span key={i} className={tone(i)}>
              {bytes[i].toString(16).toUpperCase().padStart(2, "0")}{" "}
            </span>
          ))}
          {" ".repeat((8 - row.length) * 3)}{" "}
          {row.map((i) => (
            <span key={i} className={tone(i)}>
              {bytes[i] >= 0x20 && bytes[i] < 0x7f
                ? String.fromCharCode(bytes[i])
                : "·"}
            </span>
          ))}
        </motion.div>
      ))}
    </pre>
  );
}

// A number that rolls through random digits before it settles, like a
// display finding its value.
function Rolling({ value }: { value: string }) {
  const [shown, setShown] = useState(value.replace(/\d/g, "0"));
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 420;
      if (t >= 1) return setShown(value);
      setShown(value.replace(/\d/g, () => String((Math.random() * 10) | 0)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown}</>;
}

// The tuning dial: ticks across, and a needle that springs to centre on a
// lock — or drifts and settles off it for a link that's been heard before.
function Dial({ locked }: { locked: boolean }) {
  useEffect(() => {
    if (!locked) return;
    const t = window.setTimeout(() => sound.lock(), 380);
    return () => window.clearTimeout(t);
  }, [locked]);

  const ticks = Array.from({ length: 21 }, (_, i) => i * 10);
  return (
    <svg viewBox="-4 0 208 34" className="block h-9 w-full" aria-hidden="true">
      {ticks.map((x) => (
        <line
          key={x}
          x1={x}
          x2={x}
          y1={x % 40 === 0 ? 20 : 25}
          y2={31}
          stroke="#a1a1aa"
          strokeWidth={1.2}
        />
      ))}
      <motion.g
        initial={{ x: -70 }}
        animate={{ x: locked ? 0 : -34 }}
        transition={
          locked
            ? { type: "spring", bounce: 0.35, duration: 0.7, delay: 0.1 }
            : { duration: 1.4, ease: [0.3, 0.7, 0.4, 1] }
        }
      >
        <line
          x1={100}
          x2={100}
          y1={2}
          y2={34}
          stroke="#3b82f6"
          strokeWidth={2}
        />
        <circle cx={100} cy={4} r={3} fill="#3b82f6" />
      </motion.g>
    </svg>
  );
}

function Lock(props: {
  tap: Tap;
  canSign: boolean;
  onSign: () => void;
  onTuneIn: () => void;
}) {
  const { tap, canSign, onSign, onTuneIn } = props;
  const locked = LOCKED.has(tap.status);
  const n = tap.counter;

  const label = {
    fresh: "TAP NO.",
    yours: "TAP NO.",
    offline: "TAP NO.",
    replay: "TAP NO. · ALREADY HEARD",
    stranger: "TAP NO. · NOT MY CARD",
    none: "NOTHING ON THIS FREQUENCY",
  }[tap.status];

  const line =
    tap.status === "fresh" && n !== null
      ? `You’re the ${ordinal(n)} phone to touch this card.`
      : tap.status === "yours"
        ? tap.signedId !== null
          ? `You tuned in on this tap ${ago(tap.seenAt)}, and signed the wall.`
          : `You tuned in on this tap ${ago(tap.seenAt)}.`
        : tap.status === "offline"
          ? "You tapped my card. I couldn’t check the count just now."
          : tap.status === "replay"
            ? `Someone tuned in on this tap ${ago(tap.seenAt)}. Hold your phone to the card to get your own.`
            : tap.status === "stranger"
              ? "That’s an NFC tag, just not one of my cards."
              : "This page tunes in when you hold your phone to my card.";

  return (
    <div className="flex flex-col">
      <p className="font-mono text-[11px] tracking-[0.14em] text-[#d4d4d8]">
        {label}
      </p>
      <p
        className={`mt-1 font-sans text-[clamp(7rem,38vw,10.5rem)] leading-[0.86] font-semibold tracking-[-0.06em] tabular-nums ${
          locked ? "text-[#fafafa]" : "text-[#52525b]"
        }`}
      >
        {n === null ? "—" : <Rolling value={String(n)} />}
      </p>
      <p className="mt-5 max-w-[24ch] font-serif text-[19px] leading-[1.35] text-balance text-[#d4d4d8] italic">
        {line}
      </p>

      <div className="mt-8">
        <Dial locked={locked} />
      </div>

      <motion.div
        className="mt-8 flex flex-col gap-3"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.7, duration: 0.3 }}
      >
        {canSign ? (
          <Button onClick={onSign}>Sign the wall</Button>
        ) : tap.signedId !== null ? (
          <Button href={`/guestbook/wall?s=${tap.signedId}`}>
            See your signature on the wall
          </Button>
        ) : null}
        <Button quiet={canSign || tap.signedId !== null} onClick={onTuneIn}>
          {locked ? "Tune in" : "Tune in anyway"}
        </Button>
      </motion.div>
    </div>
  );
}

function Button(props: {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  quiet?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  const { children, onClick, href, quiet, disabled, type = "button" } = props;
  const className = `flex h-12 w-full items-center justify-center rounded-full text-[15px] font-medium transition-[transform,opacity] duration-100 [text-shadow:none] active:scale-[0.97] disabled:opacity-35 disabled:active:scale-100 ${
    quiet
      ? "border border-[#52525b] bg-[#0b0b0c]/60 text-[#fafafa]"
      : "bg-[#fafafa] text-[#0a0a0a]"
  }`;
  return href ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={className}
    >
      {children}
    </button>
  );
}

// The signing pad, on the static: white ink, with a dark halo that wipes
// the static away around each stroke like a finger on a fogged window.
function SignOnStatic(props: {
  counter: number | null;
  onBack: () => void;
  onSigned: (signature: Signature) => void;
}) {
  const { counter, onBack, onSigned } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drawing = useRef(false);
  const [penDown, setPenDown] = useState(false);

  const points = strokes.reduce((total, s) => total + s.length, 0);
  const ready = points >= LIMITS.minPoints && !sending;

  const paths = useMemo(
    () =>
      strokes.map((stroke, i) =>
        inkPath(stroke, !(penDown && i === strokes.length - 1)),
      ),
    [strokes, penDown],
  );

  const toPad = (event: PointerEvent): Point => {
    const box = svgRef.current!.getBoundingClientRect();
    return [
      Math.round(((event.clientX - box.left) / box.width) * PAD.width),
      Math.round(((event.clientY - box.top) / box.height) * PAD.height),
    ];
  };

  const down = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || strokes.length >= LIMITS.strokes) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    setPenDown(true);
    setError(null);
    setStrokes((all) => [...all, [toPad(event)]]);
    sound.penDown();
  };

  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (!drawing.current) return;
    const [x, y] = toPad(event);
    setStrokes((all) => {
      const current = all[all.length - 1];
      const [lx, ly] = current[current.length - 1];
      if (Math.hypot(x - lx, y - ly) < 2) return all;
      if (current.length >= LIMITS.pointsPerStroke) return all;
      return [...all.slice(0, -1), [...current, [x, y]]];
    });
  };

  const up = () => {
    drawing.current = false;
    setPenDown(false);
  };

  const transmit = async () => {
    if (!ready) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/signatures", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          via: "tap",
          name,
          message,
          strokes,
          website: honeypot,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.signature) {
        setError(ERRORS[body.error] ?? ERRORS.offline);
        setSending(false);
        return;
      }
      sound.signature();
      onSigned(body.signature);
    } catch {
      setError(ERRORS.offline);
      setSending(false);
    }
  };

  const field =
    "h-12 w-full rounded-xl border border-[#27272a] bg-[#0b0b0c]/70 px-4 text-base text-[#fafafa] placeholder:text-[#71717a] focus:border-[#52525b] focus:outline-none";

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        transmit();
      }}
      className="flex flex-col"
    >
      <p className="font-mono text-[11px] tracking-[0.14em] text-[#d4d4d8]">
        TRANSMIT TO THE WALL{counter !== null ? ` · TAP ${counter}` : ""}
      </p>
      <h2 className="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.02em]">
        Sign on the static.
      </h2>
      <p className="mt-1 font-serif text-[17px] text-[#d4d4d8] italic">
        Your tap is your pass. No account needed.
      </p>

      <motion.div
        className="relative mt-5"
        animate={sending ? { opacity: [1, 0.55, 1] } : { opacity: 1 }}
        transition={
          sending ? { duration: 0.9, repeat: Infinity } : { duration: 0.2 }
        }
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${PAD.width} ${PAD.height}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          role="img"
          aria-label="Signing pad: draw your signature with a finger, mouse or pen"
          className="block h-auto w-full cursor-crosshair touch-none select-none"
        >
          <defs>
            <filter id="tap-clear" x="-10%" y="-10%" width="120%" height="120%">
              <feGaussianBlur stdDeviation="14" />
            </filter>
          </defs>
          <text
            x="40"
            y="320"
            fontSize="40"
            fill="#52525b"
            className="font-serif"
          >
            ×
          </text>
          <line
            x1="90"
            x2="960"
            y1="320"
            y2="320"
            stroke="#3f3f46"
            strokeWidth="2"
          />
          {/* The halo wipes the static first, then the ink goes on top. */}
          <g filter="url(#tap-clear)">
            {paths.map((d, i) => (
              <path
                key={i}
                d={d}
                fill={PAGE}
                stroke={PAGE}
                strokeWidth={44}
                strokeLinejoin="round"
              />
            ))}
          </g>
          {paths.map((d, i) => (
            <path key={i} d={d} fill={INK} />
          ))}
        </svg>
        {strokes.length === 0 ? (
          <p className="pointer-events-none absolute top-3 left-1 text-sm text-[#a1a1aa]">
            Sign here
          </p>
        ) : null}
      </motion.div>

      <div className="mt-4 flex flex-col gap-2">
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={LIMITS.name}
          autoComplete="name"
          placeholder="Your name (optional)"
          aria-label="Your name (optional)"
          className={field}
        />
        <input
          type="text"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          maxLength={LIMITS.message}
          placeholder="Say hi (optional)"
          aria-label="A note to leave with it (optional)"
          className={field}
        />
        {/* A honeypot: hidden from people, filled in by bots. */}
        <input
          type="text"
          name="website"
          value={honeypot}
          onChange={(event) => setHoneypot(event.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="absolute -left-[9999px] h-px w-px opacity-0"
        />
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-[#fbbf24]">
          {error}
        </p>
      ) : null}

      <div className="mt-5 flex flex-col gap-3">
        <Button type="submit" disabled={!ready}>
          {sending ? "Transmitting…" : "Transmit"}
        </Button>
        <div className="flex justify-between px-1 text-sm text-[#d4d4d8]">
          <button type="button" onClick={onBack} className="py-2">
            Back
          </button>
          {strokes.length > 0 ? (
            <button
              type="button"
              onClick={() => setStrokes([])}
              disabled={sending}
              className="py-2"
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>
    </form>
  );
}

function Received(props: {
  signature: Signature;
  counter: number | null;
  onTuneIn: () => void;
}) {
  const { signature, counter, onTuneIn } = props;
  return (
    <div className="flex flex-col">
      <p className="font-mono text-[11px] tracking-[0.14em] text-[#4ade80]">
        RECEIVED
      </p>
      <h2 className="mt-2 text-[44px] leading-[1.02] font-semibold tracking-[-0.04em]">
        You’re on the wall.
      </h2>
      <svg
        viewBox={inkViewBox(signature.strokes)}
        role="img"
        aria-label="Your signature"
        className="mt-6 block h-28 w-full"
      >
        {signature.strokes.map((stroke, i) => (
          <path key={i} d={inkPath(stroke)} fill={INK} />
        ))}
      </svg>
      <p className="mt-4 font-serif text-[19px] text-[#d4d4d8] italic">
        {counter !== null
          ? `Signed in person, on tap ${counter}.`
          : "Signed in person."}
      </p>
      <div className="mt-8 flex flex-col gap-3">
        <Button href={`/guestbook/wall?s=${signature.id}`}>
          See it on the wall
        </Button>
        <Button quiet onClick={onTuneIn}>
          Tune in
        </Button>
      </div>
    </div>
  );
}
