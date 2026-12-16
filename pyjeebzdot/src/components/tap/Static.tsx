import { useEffect, useRef } from "react";

// Live TV static behind the NFC tap page: a canvas of random, mostly dark
// grey pixels, redrawn about 18 times a second at half the screen's
// resolution and scaled up without smoothing, so each grain stays crisp.
// `level` is its opacity, eased between the page's phases. Reduced motion
// gets one still frame.

const FPS = 18;
const MAX_WIDTH = 720;

export function Static({ level }: { level: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let image: ImageData;
    let pixels: Uint32Array;
    const resize = () => {
      const scale = Math.min(0.5, MAX_WIDTH / window.innerWidth);
      canvas.width = Math.ceil(window.innerWidth * scale);
      canvas.height = Math.ceil(window.innerHeight * scale);
      image = ctx.createImageData(canvas.width, canvas.height);
      pixels = new Uint32Array(image.data.buffer);
      draw();
    };
    const draw = () => {
      for (let i = 0; i < pixels.length; i++) {
        // Squared, so most grains are dark and a few flare bright.
        const r = Math.random();
        const v = (r * r * 230) | 0;
        pixels[i] = 0xff000000 | (v << 16) | (v << 8) | v;
      }
      ctx.putImageData(image, 0, 0);
    };

    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 1000 / FPS) return;
      last = now;
      draw();
    };

    resize();
    window.addEventListener("resize", resize);
    if (!still) raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-700 [image-rendering:pixelated]"
      style={{ opacity: level }}
    />
  );
}
