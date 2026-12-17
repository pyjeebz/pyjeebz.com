import { useEffect, useRef } from "react";
import { runStatic } from "../../lib/static";

// The NFC tap page's static (lib/static.ts), full screen. `level` is its
// opacity, eased between the page's phases.

export function Static({ level }: { level: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => (ref.current ? runStatic(ref.current) : undefined), []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-700 [image-rendering:pixelated]"
      style={{ opacity: level }}
    />
  );
}
