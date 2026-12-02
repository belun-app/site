/** Drawing the wheel: sectors, hub, pointer, confetti and the ticking sound. */
import type { WheelSegment } from "@belun/tool-engines/utility/spin-the-wheel";

const FONT = "system-ui, -apple-system, Segoe UI, sans-serif";

/** Shorten a label with an ellipsis until it fits the slice. */
function fitLabel(ctx: CanvasRenderingContext2D, label: string, maxWidth: number): string {
  if (ctx.measureText(label).width <= maxWidth) return label;
  const chars = [...label];
  let low = 1;
  let high = chars.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (ctx.measureText(`${chars.slice(0, mid).join("")}…`).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return `${chars.slice(0, low).join("")}…`;
}

/** The sectors and their labels, centred on the origin, not rotated. */
export function paintSectors(
  ctx: CanvasRenderingContext2D,
  segments: readonly WheelSegment[],
  radius: number,
): void {
  for (const segment of segments) {
    ctx.beginPath();
    if (segments.length > 1) ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, segment.startAngle, segment.endAngle);
    ctx.closePath();
    ctx.fillStyle = segment.color;
    ctx.fill();
    // A hairline divider keeps two same-coloured neighbours readable.
    if (segments.length > 1 && segments.length <= 200) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const width = segment.endAngle - segment.startAngle;
    let fontSize = Math.min(22, radius * 0.16, width * radius * 0.62);
    // Too thin to read: the sector keeps its colour, the name is in the odds list.
    if (fontSize < 5.5) continue;
    ctx.save();
    ctx.rotate(segment.midAngle);
    ctx.fillStyle = segment.textColor;
    ctx.font = `600 ${fontSize}px ${FONT}`;
    // A long label gets smaller type first, an ellipsis only after that.
    const room = (radius * 0.76) / ctx.measureText(segment.label).width;
    if (room < 1 && fontSize > 10) {
      fontSize = Math.max(10, fontSize * room);
      ctx.font = `600 ${fontSize}px ${FONT}`;
    }
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(fitLabel(ctx, segment.label, radius * 0.76), radius - fontSize * 0.6, 0);
    ctx.restore();
  }
}

/** Hub and pointer stay put while the wheel turns. */
export function paintFixed(ctx: CanvasRenderingContext2D, center: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(center, center, Math.max(10, radius * 0.1), 0, Math.PI * 2);
  ctx.fillStyle = "#fafafa";
  ctx.fill();
  ctx.strokeStyle = "rgba(24, 24, 27, 0.25)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const s = Math.max(1, radius / 210);
  ctx.beginPath();
  ctx.moveTo(center, 20 * s);
  ctx.lineTo(center - 11 * s, 0);
  ctx.lineTo(center + 11 * s, 0);
  ctx.closePath();
  ctx.fillStyle = "#18181b";
  ctx.fill();
  ctx.strokeStyle = "#fafafa";
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function paintEmpty(ctx: CanvasRenderingContext2D, center: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(center, center, radius, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(113, 113, 122, 0.12)";
  ctx.fill();
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  spin: number;
  angle: number;
  color: string;
}

export function confetti(canvas: HTMLCanvasElement, colors: readonly string[]): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = canvas.clientWidth || 320;
  const particles: Particle[] = Array.from({ length: 110 }, () => ({
    x: size / 2 + (Math.random() - 0.5) * size * 0.3,
    y: size * 0.45,
    vx: (Math.random() - 0.5) * 9,
    vy: -Math.random() * 11 - 3,
    size: 4 + Math.random() * 5,
    spin: (Math.random() - 0.5) * 0.3,
    angle: Math.random() * Math.PI,
    color: colors[Math.floor(Math.random() * colors.length)] ?? "#1d4ed8",
  }));
  const start = performance.now();
  const lifetime = 1800;

  function frame(now: number): void {
    if (!ctx) return;
    const elapsed = now - start;
    // The canvas may have been resized since (full screen): clear it in its own pixels.
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    if (elapsed > lifetime) return;
    ctx.globalAlpha = Math.max(0, 1 - elapsed / lifetime);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.32;
      p.vx *= 0.995;
      p.angle += p.spin;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/** Short ticks while sectors pass the pointer, a three-note chord at the stop. */
export class WheelSound {
  private ctx: AudioContext | null = null;
  private lastTick = 0;

  /** Must run inside a click, or the browser keeps the context suspended. */
  unlock(): void {
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
    } catch {
      this.ctx = null;
    }
  }

  private note(frequency: number, at: number, length: number, volume: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length);
  }

  tick(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTick < 0.03) return;
    this.lastTick = now;
    this.note(1100, now, 0.04, 0.12);
  }

  finish(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const [i, f] of [523.25, 659.25, 783.99].entries()) {
      this.note(f, now + i * 0.11, 0.5, 0.16);
    }
  }
}
