"use client";
import { useEffect, useRef } from "react";
import { useData } from "@/components/DataProvider";
import { Button } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

// The crabbots.com crab (two leg frames), corals and a seagull, as pixel rows; "#" is a filled pixel.
const CRAB = [
  ["..########..", "..#.####.#..", "############", "############", "..########..", "..########..", "..#.#..#.#..", "..#.#..#.#.."],
  ["..########..", "###.####.###", "############", "..########..", "..########..", "..########..", "...#.##.#...", "...#.##.#..."],
];
const CORALS = [
  ["#.#..", "#.#.#", "###.#", ".####", "..#..", "..#..", ".###."],
  ["#.#", "###", ".#.", ".#.", "###"],
  ["#..#..#", "#.##.##", "###.##.", ".#####.", "...#...", "..###.."],
];
// Ducking crab: shorter, so a low seagull passes over it.
const DUCK = ["..########..", "###.####.###", "############", "..########..", "..#.#..#.#.."];
// From level 3: about 44px tall, still clearable but the jump has to be timed.
const TALL_CORAL = ["#...#", "#.#.#", "###.#", ".#.##", ".###.", "..#..", "#.#..", "###.#", ".####", "..#..", ".###."];
// From level 5: flies at head height. Duck under it, or time a high jump over it.
const GULL = [
  ["#.......#", ".#.....#.", "..##.##..", "...###..."],
  [".........", "...###...", "..##.##..", ".#.....#."],
];

const S = 4; // screen pixels per sprite pixel
const H = 120; // canvas height
const GROUND = H - 1;
const CRAB_X = 24;
const GRAVITY = 2900;
const JUMP = -720;
const BEST_KEY = "crab-game-best";
const TALL_LEVEL = 2; // shown as LEVEL 3
const GULL_LEVEL = 4; // shown as LEVEL 5
const GULL_LIFT = 22; // hits a standing crab (32px), clears a ducking one (20px)

/** lift: gap between the ground and the obstacle's bottom; speedUp: extra speed relative to the ground. */
type Obstacle = { x: number; frames: string[][]; lift: number; speedUp: number; colour: string };

function drawPixels(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === "#") ctx.fillRect(Math.round(x + i * S), Math.round(y + j * S), S, S);
  });
}

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(t.tagName));

/** A dino-style runner: space, arrow up or a tap makes the crab jump over coral. */
export function CrabGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const duckRef = useRef(false);
  const { me, profiles } = useData();
  const topRef = useRef<{ name: string; best: number } | null>(null); // team-wide best, drawn top left
  const saveRef = useRef<(score: number) => void>(() => {});
  const bestRef = useRef(0); // your own best (HI): the higher of this browser's and your saved one

  // Team leaderboard: one best score per person in game_scores (migration 0004).
  useEffect(() => {
    const supabase = createClient();
    let myBest: number | null = null; // null until loaded, so we never overwrite a higher saved score
    const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name || "Someone";
    supabase
      .from("game_scores")
      .select("user_id, best")
      .order("best", { ascending: false })
      .then(({ data, error }) => {
        if (error) return console.warn("Crab game scores:", error.message);
        const top = data[0];
        topRef.current = top ? { name: nameOf(top.user_id), best: top.best } : null;
        const saved = data.find((r) => r.user_id === me?.id)?.best ?? 0;
        myBest = saved;
        // Sync both ways: a best set before scores were saved (or on another device) counts too.
        if (bestRef.current > saved) saveRef.current(bestRef.current);
        else if (saved > bestRef.current) localStorage.setItem(BEST_KEY, String((bestRef.current = saved)));
      });
    saveRef.current = (score) => {
      if (!me || myBest === null || score <= myBest) return;
      myBest = score;
      if (score > (topRef.current?.best ?? 0)) topRef.current = { name: me.name || "You", best: score };
      supabase
        .from("game_scores")
        .upsert({ user_id: me.id, best: score, updated_at: new Date().toISOString() })
        .then(({ error }) => error && console.warn("Crab game score not saved:", error.message));
    };
  }, [me, profiles]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    const font = css.getPropertyValue("--font-tektur") || "monospace";
    const [accent, coralColour, gullColour, muted, line] = ["#ff7900", "#a1a1a1", "#ffffff", "#a1a1a1", "#2a2a2a"];

    let width = 0;
    let phase: "idle" | "run" | "over" = "idle";
    let y = 0; // crab height above the ground (negative is up)
    let vy = 0;
    let speed = 0;
    let dist = 0;
    let obstacles: Obstacle[] = [];
    let nextGap = 0;
    let level = 0;
    let flash = 0; // seconds left to show the level banner
    let banner = "";
    let forced: "tall" | "gull" | null = null; // a new obstacle type always shows up right when it unlocks
    bestRef.current = Math.max(bestRef.current, Number(localStorage.getItem(BEST_KEY)) || 0);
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
      speed = 520;
      obstacles = [];
      nextGap = 200;
      level = flash = 0;
      forced = null;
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
        speed = Math.min(speed + 25 * dt, 1100);
        flash = Math.max(flash - dt, 0);
        if (Math.floor(score() / 250) > level) {
          level++;
          speed = Math.min(speed + 60, 1100);
          flash = 1.6;
          forced = level === TALL_LEVEL ? "tall" : level === GULL_LEVEL ? "gull" : null;
          banner = `LEVEL ${level + 1}${forced === "tall" ? " - TALL CORAL" : forced === "gull" ? " - SEAGULLS: PRESS DOWN TO DUCK" : ""}`;
        }
        dist += speed * dt;
        const ducking = duckRef.current;
        vy += GRAVITY * (ducking && y < 0 ? 3 : 1) * dt; // ducking mid-air drops you fast
        y = Math.min(y + vy * dt, 0);
        if (y === 0) vy = 0;

        for (const o of obstacles) o.x -= speed * (1 + o.speedUp) * dt;
        obstacles = obstacles.filter((o) => o.x + o.frames[0][0].length * S > 0);
        nextGap -= speed * dt;
        if (nextGap <= 0) {
          let x = width;
          const coral = (shape: string[]) => ({ x, frames: [shape], lift: 0, speedUp: 0, colour: coralColour });
          const roll = Math.random();
          const pick = forced ?? (level >= GULL_LEVEL && roll < 0.3 ? "gull" : level >= TALL_LEVEL && roll < 0.55 ? "tall" : null);
          forced = null;
          if (pick === "gull") {
            obstacles.push({ x, frames: GULL, lift: GULL_LIFT, speedUp: 0.15, colour: gullColour });
            x += GULL[0][0].length * S;
          } else if (pick === "tall") {
            obstacles.push(coral(TALL_CORAL)); // always alone: a tall one inside a cluster is too much
            x += TALL_CORAL[0].length * S;
          } else {
            // Clusters of 2-3 corals show up once you are past the first stretch.
            const count = score() < 80 ? 1 : 1 + Math.floor(Math.random() * Math.min(3, 1 + level + Math.random() * 2));
            for (let i = 0; i < count; i++) {
              const shape = CORALS[Math.floor(Math.random() * CORALS.length)];
              obstacles.push(coral(shape));
              x += (shape[0].length + 1) * S;
            }
          }
          // Always leave room to land and jump again: one jump covers about speed * 0.5 px.
          nextGap = x - width + speed * 0.55 + Math.random() * 280;
        }

        // Hit test with a small forgiving inset.
        const crabBottom = GROUND + y;
        const crabTop = crabBottom - (ducking ? DUCK : CRAB[0]).length * S;
        const hit = obstacles.some((o) => {
          const bottom = GROUND - o.lift;
          const top = bottom - o.frames[0].length * S;
          const w = o.frames[0][0].length * S;
          return CRAB_X + 6 < o.x + w - 2 && CRAB_X + 12 * S - 6 > o.x + 2 && crabBottom - 4 > top + 2 && crabTop + 4 < bottom - 2;
        });
        if (hit) {
          phase = "over";
          if (score() > bestRef.current) localStorage.setItem(BEST_KEY, String((bestRef.current = score())));
          saveRef.current(score());
        }
      }

      ctx.clearRect(0, 0, width, H);
      ctx.fillStyle = line;
      ctx.fillRect(0, GROUND, width, 1);

      for (const o of obstacles) {
        ctx.fillStyle = o.colour;
        const f = o.frames[Math.floor(now / 160) % o.frames.length];
        drawPixels(ctx, f, o.x, GROUND - o.lift - f.length * S);
      }

      ctx.fillStyle = accent;
      const legs = phase === "run" && y === 0 ? Math.floor(dist / 30) % 2 : 0;
      const sprite = phase === "run" && duckRef.current ? DUCK : CRAB[legs];
      drawPixels(ctx, sprite, CRAB_X, GROUND + y - sprite.length * S);

      ctx.fillStyle = muted;
      ctx.font = `600 13px ${font}`;
      const top = topRef.current;
      if (top) {
        ctx.textAlign = "left";
        ctx.fillText(`TOP SCORE  ${top.name.toUpperCase().slice(0, 18)}  ${String(top.best).padStart(5, "0")}`, 4, 16);
      }
      ctx.textAlign = "right";
      ctx.fillText(`HI ${String(bestRef.current).padStart(5, "0")}  ${String(score()).padStart(5, "0")}`, width - 4, 16);
      ctx.textAlign = "center";
      if (phase === "idle") ctx.fillText("PRESS SPACE OR TAP TO PLAY", width / 2, 48);
      if (phase === "run" && flash > 0) {
        ctx.fillStyle = accent;
        ctx.fillText(banner, width / 2, 48);
      }
      if (phase === "over") ctx.fillText("GAME OVER - SPACE OR TAP TO RETRY", width / 2, 48);

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.code === "ArrowDown" || e.code === "KeyS") {
        e.preventDefault();
        duckRef.current = e.type === "keydown";
        return;
      }
      if (e.type !== "keydown" || (e.code !== "Space" && e.code !== "ArrowUp")) return;
      e.preventDefault(); // keep space from scrolling the page
      if (!e.repeat) jump();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    canvas.addEventListener("pointerdown", jump);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      canvas.removeEventListener("pointerdown", jump);
    };
  }, []);

  const duck = (e: React.PointerEvent) => {
    e.preventDefault(); // don't take focus, so space still jumps afterwards
    duckRef.current = e.type === "pointerdown";
  };

  return (
    <div>
      <canvas ref={canvasRef} className="block h-[120px] w-full cursor-pointer touch-manipulation" aria-label="Crab game: space or tap to jump over coral, down arrow or the Duck button to duck under seagulls" />
      <div className="mt-2 flex items-center justify-end gap-3">
        <span className="hidden text-xs text-muted sm:inline">Space: jump · Down: duck</span>
        <Button tabIndex={-1} className="touch-none select-none" onPointerDown={duck} onPointerUp={duck} onPointerLeave={duck} onPointerCancel={duck}>
          Duck
        </Button>
      </div>
    </div>
  );
}
