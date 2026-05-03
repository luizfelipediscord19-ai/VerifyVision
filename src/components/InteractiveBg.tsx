import { useEffect, useRef, useState } from "react";

interface Dot {
  x: number;
  y: number;
  baseX: number;
  baseY: number;
  vx: number;
  vy: number;
  r: number;
  baseAlpha: number;
  alpha: number;
}

export function InteractiveBg() {
  const ref = useRef<HTMLCanvasElement>(null);
  const mouse = useRef({ x: -9999, y: -9999 });
  const [isHovering, setIsHovering] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = window.innerWidth;
    let h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.scale(dpr, dpr);

    const INTERACTION_RADIUS = 150;
    const GLOW_RADIUS = 250;
    const LINE_DIST = 100;
    const count = Math.min(120, Math.floor((w * h) / 15000));

    const dots: Dot[] = Array.from({ length: count }, () => {
      const x = Math.random() * w;
      const y = Math.random() * h;
      return {
        x, y, baseX: x, baseY: y,
        vx: (Math.random() - 0.5) * 0.15,
        vy: (Math.random() - 0.5) * 0.15,
        r: Math.random() * 1.5 + 0.5,
        baseAlpha: Math.random() * 0.15 + 0.05,
        alpha: 0.05,
      };
    });

    const onResize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(dpr, dpr);
    };

    const onMouseMove = (e: MouseEvent) => {
      mouse.current.x = e.clientX;
      mouse.current.y = e.clientY;
      setIsHovering(true);
    };
    const onTouchMove = (e: TouchEvent) => {
      mouse.current.x = e.touches[0].clientX;
      mouse.current.y = e.touches[0].clientY;
      setIsHovering(true);
    };
    const onLeave = () => {
      mouse.current.x = -9999;
      mouse.current.y = -9999;
      setIsHovering(false);
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const mx = mouse.current.x;
      const my = mouse.current.y;

      // Draw grid lines
      ctx.strokeStyle = "rgba(255, 255, 255, 0.03)";
      ctx.lineWidth = 0.5;
      const gridSize = 48;

      // Vertical lines
      for (let x = 0; x < w; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      // Horizontal lines
      for (let y = 0; y < h; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        d.baseX += d.vx;
        d.baseY += d.vy;
        if (d.baseX < 0 || d.baseX > w) d.vx *= -1;
        if (d.baseY < 0 || d.baseY > h) d.vy *= -1;

        const ddx = d.baseX - mx;
        const ddy = d.baseY - my;
        const dist = Math.sqrt(ddx * ddx + ddy * ddy);

        if (dist < INTERACTION_RADIUS && dist > 0) {
          const force = (1 - dist / INTERACTION_RADIUS) * 30;
          d.x += (d.baseX + (ddx / dist) * force - d.x) * 0.15;
          d.y += (d.baseY + (ddy / dist) * force - d.y) * 0.15;
        } else {
          d.x += (d.baseX - d.x) * 0.08;
          d.y += (d.baseY - d.y) * 0.08;
        }

        const targetAlpha = dist < GLOW_RADIUS
          ? d.baseAlpha + (1 - dist / GLOW_RADIUS) * 0.6
          : d.baseAlpha;
        d.alpha += (targetAlpha - d.alpha) * 0.05;

        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${d.alpha})`;
        ctx.fill();

        // Draw connections
        for (let j = i + 1; j < dots.length; j++) {
          const q = dots[j];
          const lx = d.x - q.x;
          const ly = d.y - q.y;
          const ld = Math.sqrt(lx * lx + ly * ly);
          if (ld < LINE_DIST) {
            const lineAlpha = (1 - ld / LINE_DIST) * Math.min(d.alpha, q.alpha) * 0.4;
            ctx.strokeStyle = `rgba(255,255,255,${lineAlpha})`;
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
      }

      // Mouse glow
      if (mx > 0 && my > 0) {
        const g = ctx.createRadialGradient(mx, my, 0, mx, my, GLOW_RADIUS);
        g.addColorStop(0, "rgba(255,255,255,0.03)");
        g.addColorStop(0.4, "rgba(255,255,255,0.01)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, GLOW_RADIUS, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      className="pointer-events-none fixed inset-0 -z-10"
    />
  );
}
