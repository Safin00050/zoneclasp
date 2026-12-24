"use client";

import { useEffect, useRef } from "react";

type Star = { x: number; y: number; r: number; a: number; twinkle: number };
type Comet = { x: number; y: number; vx: number; vy: number; len: number; life: number; max: number };

export function LivingBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = window.matchMedia("(max-width: 720px), (pointer: coarse)");
    let stars: Star[] = [];
    let comets: Comet[] = [];
    let frame = 0;
    let running = true;
    let width = 0;
    let height = 0;
    let nextCometAt = 0;
    let last = 0;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, mobile.matches ? 1.25 : 1.75);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = mobile.matches
        ? Math.max(28, Math.min(48, Math.round((width * height) / 28000)))
        : Math.max(46, Math.min(90, Math.round((width * height) / 22000)));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 0.9 + 0.3,
        a: Math.random() * 0.35 + 0.12,
        twinkle: Math.random() * Math.PI * 2,
      }));
      comets = [];
      if (reduce.matches) draw(performance.now());
    };

    const spawn = () => {
      const fromLeft = Math.random() > 0.45;
      const speed = mobile.matches ? 7.2 + Math.random() * 2.4 : 8.4 + Math.random() * 3.2;
      comets.push({
        x: fromLeft ? Math.random() * width * 0.7 : width * 0.3 + Math.random() * width * 0.7,
        y: -20 - Math.random() * 80,
        vx: (fromLeft ? 1 : -1) * (2.4 + Math.random() * 1.8),
        vy: speed,
        len: mobile.matches ? 46 + Math.random() * 28 : 64 + Math.random() * 42,
        life: 0,
        max: 70 + Math.random() * 40,
      });
    };

    const draw = (time: number) => {
      context.fillStyle = "#000";
      context.fillRect(0, 0, width, height);

      for (const star of stars) {
        const glow = reduce.matches ? star.a : star.a + Math.sin(time / 1400 + star.twinkle) * 0.08;
        context.fillStyle = `rgba(226, 240, 255, ${Math.max(0.08, glow)})`;
        context.beginPath();
        context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        context.fill();
      }

      for (const comet of comets) {
        const fade = Math.max(0, 1 - comet.life / comet.max);
        const mag = Math.hypot(comet.vx, comet.vy) || 1;
        const tx = comet.x - (comet.vx / mag) * comet.len;
        const ty = comet.y - (comet.vy / mag) * comet.len;
        const gradient = context.createLinearGradient(comet.x, comet.y, tx, ty);
        gradient.addColorStop(0, `rgba(244, 251, 255, ${0.95 * fade})`);
        gradient.addColorStop(0.35, `rgba(186, 220, 255, ${0.45 * fade})`);
        gradient.addColorStop(1, "rgba(186, 220, 255, 0)");
        context.strokeStyle = gradient;
        context.lineWidth = mobile.matches ? 1.15 : 1.35;
        context.lineCap = "round";
        context.beginPath();
        context.moveTo(comet.x, comet.y);
        context.lineTo(tx, ty);
        context.stroke();
        context.fillStyle = `rgba(255, 255, 255, ${0.9 * fade})`;
        context.beginPath();
        context.arc(comet.x, comet.y, 1.15, 0, Math.PI * 2);
        context.fill();
      }
    };

    const step = (time: number) => {
      if (!running) return;
      const dt = last ? Math.min(32, time - last) : 16;
      last = time;
      if (!reduce.matches) {
        if (time >= nextCometAt && comets.length < (mobile.matches ? 2 : 3)) {
          spawn();
          nextCometAt = time + (mobile.matches ? 1400 : 700) + Math.random() * (mobile.matches ? 2200 : 1600);
        }
        const scale = dt / 16;
        comets = comets.filter((comet) => {
          comet.x += comet.vx * scale;
          comet.y += comet.vy * scale;
          comet.life += scale;
          return comet.life < comet.max && comet.y < height + 80 && comet.x > -80 && comet.x < width + 80;
        });
      }
      draw(time);
      if (!reduce.matches) frame = window.requestAnimationFrame(step);
    };

    const start = () => {
      window.cancelAnimationFrame(frame);
      running = true;
      last = 0;
      nextCometAt = performance.now() + 400;
      frame = window.requestAnimationFrame(step);
    };

    const stop = () => {
      running = false;
      window.cancelAnimationFrame(frame);
    };

    const onVisibility = () => {
      document.documentElement.classList.toggle("tab-hidden", document.hidden);
      if (document.hidden) stop();
      else start();
    };

    const onMotion = () => {
      stop();
      start();
    };

    resize();
    start();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    reduce.addEventListener("change", onMotion);
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      reduce.removeEventListener("change", onMotion);
    };
  }, []);

  return (
    <div className="living" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
