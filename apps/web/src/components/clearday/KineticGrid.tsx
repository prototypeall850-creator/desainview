import { useEffect, useRef } from 'react';

/**
 * Clearday Kinetic Blueprint Grid canvas overlay for Sky Panel and Closing Card.
 * Respects prefers-reduced-motion with a crisp static rest frame.
 */
export function KineticGrid({ cellSize = 80, fadeBottom = true }: { cellSize?: number; fadeBottom?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let pointer = { x: -9999, y: -9999, active: false };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const cols = Math.ceil(w / cellSize) + 2;
      const rows = Math.ceil(h / cellSize) + 1;
      const offsetX = (w / 2) % cellSize;

      // Vertical & horizontal lines centered on panel
      for (let i = -1; i < cols; i++) {
        const x = offsetX + i * cellSize;
        for (let j = 0; j < rows; j++) {
          const y = j * cellSize;
          const dist = Math.hypot(x - pointer.x, y - pointer.y);
          const rawStr = pointer.active && !reduce && dist < 190 ? Math.pow(1 - dist / 190, 3) : 0;
          const alpha = 0.09 + 0.65 * rawStr;
          const dotR = 0.9 + 1.6 * rawStr;

          ctx.fillStyle = `rgba(255,255,255,${Math.min(0.95, 0.05 + rawStr * 0.85)})`;
          ctx.beginPath();
          ctx.arc(x, y, dotR, 0, Math.PI * 2);
          ctx.fill();

          if (j < rows - 1) {
            ctx.strokeStyle = `rgba(220,235,253,${alpha})`;
            ctx.lineWidth = 0.55 + rawStr * 1.4;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + cellSize);
            ctx.stroke();
          }
          if (i < cols - 2) {
            ctx.strokeStyle = `rgba(220,235,253,${alpha})`;
            ctx.lineWidth = 0.55 + rawStr * 1.4;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + cellSize, y);
            ctx.stroke();
          }
        }
      }

      if (pointer.active && !reduce) {
        const grad = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 190);
        grad.addColorStop(0, 'rgba(255,255,255,0.12)');
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.fillRect(pointer.x - 190, pointer.y - 190, 380, 380);
      }
    };

    const parent = canvas.parentElement;
    const onMove = (e: PointerEvent) => {
      if (reduce) return;
      const rect = canvas.getBoundingClientRect();
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top, active: true };
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };
    const onLeave = () => {
      pointer.active = false;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener('resize', resize);
    parent?.addEventListener('pointermove', onMove);
    parent?.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      parent?.removeEventListener('pointermove', onMove);
      parent?.removeEventListener('pointerleave', onLeave);
    };
  }, [cellSize]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        WebkitMaskImage: fadeBottom ? 'linear-gradient(180deg, #000 0%, #000 40%, transparent 72%)' : undefined,
        maskImage: fadeBottom ? 'linear-gradient(180deg, #000 0%, #000 40%, transparent 72%)' : undefined,
      }}
    />
  );
}
