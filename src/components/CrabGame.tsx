"use client";
import { useEffect, useRef } from "react";

// The crabbots.com crab (two leg frames) and three corals, as pixel rows; "#" is a filled pixel.
const CRAB = [
  ["..########..", "..#.####.#..", "############", "############", "..########..", "..########..", "..#.#..#.#..", "..#.#..#.#.."],
  ["..########..", "###.####.###", "############", "..########..", "..########..", "..########..", "...#.##.#...", "...#.##.#..."],
];
const CORALS = [
  ["#.#..", "#.#.#", "###.#", ".####", "..#..", "..#..", ".###."],
  ["#.#", "###", ".#.", ".#.", "###"],
  ["#..#..#", "#.##.##", "###.##.", ".#####.", "...#...", "..###.."],
];

const S = 4; // screen pixels per sprite pixel
const H = 120; // canvas height
const GROUND = H - 1;
const CRAB_X = 24;
const GRAVITY = 2900;
const JUMP = -720;
const BEST_KEY = "crab-game-best";

type Coral = { x: number; shape: string[] };

function drawPixels(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === "#") ctx.fillRect(Math.round(x + i * S), Math.round(y + j * S), S, S);
  });
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(t.tagName));

/** A dino-style runner: space, arrow up or a tap makes the crab jump over coral. */
export function CrabGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    const font = css.getPropertyValue("--font-tektur") || "monospace";
    const [accent, coralColour, muted, line] = ["#ff7900", "#a1a1a1", "#a1a1a1", "#2a2a2a"];

    let width = 0;
    let phase: "idle" | "run" | "over" = "idle";
    let y = 0; // crab height above the ground (negative is up)
    let vy = 0;
    let speed = 0;
    let dist = 0;
    let corals: Coral[] = [];
    let nextGap = 0;
    let best = Number(localStorage.getItem(BEST_KEY)) || 0;
    let last = performance.now();
    let raf = 0;

    const resize = () => {
      width = canvas.clientWidth;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = width * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const start = () => {
      phase = "run";
      y = vy = dist = 0;
      speed = 380;
      corals = [];
      nextGap = 200;
    };

    const jump = () => {
      if (phase !== "run") return start();
      if (y === 0) vy = JUMP;
    };

    const score = () => Math.floor(dist / 40);

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (phase === "run") {
        speed = Math.min(speed + 10 * dt, 850);
        dist += speed * dt;
        vy += GRAVITY * dt;
        y = Math.min(y + vy * dt, 0);
        if (y === 0) vy = 0;

        for (const c of corals) c.x -= speed * dt;
        corals = corals.filter((c) => c.x + c.shape[0].length * S > 0);
        nextGap -= speed * dt;
        if (nextGap <= 0) {
          corals.push({ x: width, shape: CORALS[Math.floor(Math.random() * CORALS.length)] });
          nextGap = 260 + Math.random() * 360 + speed * 0.35;
        }

        // Hit test with a small forgiving inset.
        const top = GROUND + y - CRAB[0].length * S;
        const hit = corals.some((c) => {
          const cw = c.shape[0].length * S;
          const ch = c.shape.length * S;
          return CRAB_X + 6 < c.x + cw - 2 && CRAB_X + 12 * S - 6 > c.x + 2 && top + CRAB[0].length * S - 4 > GROUND - ch;
        });
        if (hit) {
          phase = "over";
          if (score() > best) localStorage.setItem(BEST_KEY, String((best = score())));
        }
      }

      ctx.clearRect(0, 0, width, H);
      ctx.fillStyle = line;
      ctx.fillRect(0, GROUND, width, 1);

      ctx.fillStyle = coralColour;
      for (const c of corals) drawPixels(ctx, c.shape, c.x, GROUND - c.shape.length * S);

      ctx.fillStyle = accent;
      const legs = phase === "run" && y === 0 ? Math.floor(dist / 30) % 2 : 0;
      drawPixels(ctx, CRAB[legs], CRAB_X, GROUND + y - CRAB[0].length * S);

      ctx.fillStyle = muted;
      ctx.font = `600 13px ${font}`;
      ctx.textAlign = "right";
      ctx.fillText(`HI ${String(best).padStart(5, "0")}  ${String(score()).padStart(5, "0")}`, width - 4, 16);
      ctx.textAlign = "center";
      if (phase === "idle") ctx.fillText("PRESS SPACE OR TAP TO PLAY", width / 2, 48);
      if (phase === "over") ctx.fillText("GAME OVER - SPACE OR TAP TO RETRY", width / 2, 48);

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onKey = (e: KeyboardEvent) => {
      if ((e.code !== "Space" && e.code !== "ArrowUp") || isTyping(e.target)) return;
      e.preventDefault(); // keep space from scrolling the page
      if (!e.repeat) jump();
    };
    window.addEventListener("keydown", onKey);
    canvas.addEventListener("pointerdown", jump);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKey);
      canvas.removeEventListener("pointerdown", jump);
    };
  }, []);

  return <canvas ref={canvasRef} className="block h-[120px] w-full cursor-pointer touch-manipulation" aria-label="Crab game: press space or tap to jump over coral" />;
}
