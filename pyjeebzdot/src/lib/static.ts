// Live TV static on a canvas: random, mostly dark grey pixels, redrawn a
// dozen or so times a second at half the screen's resolution and scaled up
// without smoothing (the canvas wants `image-rendering: pixelated`), so each
// grain stays crisp. The background of every page (layouts/Layout.astro)
// and the NFC tap page (components/tap/Static.tsx) both run it. Reduced
// motion gets one still frame. Returns a function that stops it.

export function runStatic(canvas: HTMLCanvasElement, fps = 18) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let image: ImageData;
  let pixels: Uint32Array;
  const draw = () => {
    for (let i = 0; i < pixels.length; i++) {
      // Squared, so most grains are dark and a few flare bright.
      const r = Math.random();
      const v = (r * r * 230) | 0;
      pixels[i] = 0xff000000 | (v << 16) | (v << 8) | v;
    }
    ctx.putImageData(image, 0, 0);
  };
  const resize = () => {
    const scale = Math.min(0.5, 720 / window.innerWidth);
    canvas.width = Math.ceil(window.innerWidth * scale);
    canvas.height = Math.ceil(window.innerHeight * scale);
    image = ctx.createImageData(canvas.width, canvas.height);
    pixels = new Uint32Array(image.data.buffer);
    draw();
  };

  let raf = 0;
  let last = 0;
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (now - last < 1000 / fps) return;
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
}
