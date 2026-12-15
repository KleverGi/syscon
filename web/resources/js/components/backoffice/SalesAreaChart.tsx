import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { money } from '../../state';
import type { SalesSummary } from '../../types';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const dayLabel = new Intl.DateTimeFormat('es-PE', {
  weekday: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const fullDay = new Intl.DateTimeFormat('es-PE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const asDate = (date: string) => new Date(`${date}T12:00:00Z`);

const HEIGHT = 220;
const PAD = { top: 28, right: 18, bottom: 30, left: 64 };

/** Rounds the top of the scale up to 1, 2 or 5 × a power of ten, so the grid reads easily. */
function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((n) => n * power >= value) ?? 10;
  return step * power;
}

/** Smooth path through the points without overshooting below zero (monotone cubic). */
function smoothPath(points: { x: number; y: number }[]) {
  if (points.length < 2) return points.map((p) => `M${p.x},${p.y}`).join('');
  const n = points.length;
  const dx = points.slice(1).map((p, i) => p.x - points[i].x);
  const slopes = points.slice(1).map((p, i) => (p.y - points[i].y) / dx[i]);
  const tangents = points.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === n - 1) return slopes[n - 2];
    const a = slopes[i - 1];
    const b = slopes[i];
    // A peak or a valley stays flat; elsewhere the slope is capped so the curve never overshoots.
    if (a * b <= 0) return 0;
    const mean = (a + b) / 2;
    return Math.sign(mean) * Math.min(Math.abs(mean), 3 * Math.min(Math.abs(a), Math.abs(b)));
  });
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const p = points[i];
    const q = points[i + 1];
    const h = dx[i] / 3;
    d += `C${p.x + h},${p.y + h * tangents[i]} ${q.x - h},${q.y - h * tangents[i + 1]} ${q.x},${q.y}`;
  }
  return d;
}

/** Paid sales per day (tienda web + local) as a filled curve, with a crosshair and tooltip. */
export function SalesAreaChart({ data, days }: { data: SalesSummary; days: string[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const byDay = new Map(data.sales.byDay.map((day) => [day.date, day]));
  const rows = days.map((date) => ({
    date,
    label: dayLabel.format(asDate(date)),
    orders: byDay.get(date)?.orders ?? 0,
    total: Number(byDay.get(date)?.total ?? 0),
  }));
  const top = niceMax(Math.max(...rows.map((row) => row.total), 0));
  const plotW = Math.max(width - PAD.left - PAD.right, 10);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const step = rows.length > 1 ? plotW / (rows.length - 1) : 0;
  const points = rows.map((row, i) => ({
    ...row,
    x: PAD.left + i * step,
    y: PAD.top + plotH - (row.total / top) * plotH,
  }));
  const line = smoothPath(points);
  const base = PAD.top + plotH;
  const area = `${line}L${points[points.length - 1].x},${base}L${points[0].x},${base}Z`;
  const grid = [0, 0.5, 1].map((f) => ({ value: top * f, y: base - plotH * f }));
  const best = points.reduce((a, b) => (b.total > a.total ? b : a), points[0]);
  const current = active === null ? null : points[active];
  const empty = rows.every((row) => row.total === 0);

  return (
    <section className="bo-card bo-week-card" aria-labelledby="week-sales-title">
      <div className="checkout-card-head">
        <div>
          <h2 id="week-sales-title">Ventas por día</h2>
          <p className="bo-card-sub">Tienda web y local juntos, últimos 7 días</p>
        </div>
        <Link className="link-button" to="/admin/reportes/ventas">
          Ver reporte
        </Link>
      </div>
      {empty ? (
        <p className="muted">Sin ventas pagadas en los últimos 7 días.</p>
      ) : (
        <div className="bo-area" ref={box} onMouseLeave={() => setActive(null)}>
          <svg width={width} height={HEIGHT} role="img" aria-label="Ventas pagadas por día">
            <defs>
              <linearGradient id="bo-area-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {grid.map((g) => (
              <g key={g.y} className="bo-area-grid">
                <line x1={PAD.left} x2={width - PAD.right} y1={g.y} y2={g.y} />
                <text x={PAD.left - 10} y={g.y + 4} textAnchor="end">
                  {money(g.value)}
                </text>
              </g>
            ))}
            <path d={area} fill="url(#bo-area-fill)" />
            <path d={line} className="bo-area-line" />
            {current && (
              <line
                className="bo-area-cross"
                x1={current.x}
                x2={current.x}
                y1={PAD.top - 8}
                y2={base}
              />
            )}
            {points.map((p, i) => (
              <circle
                key={p.date}
                cx={p.x}
                cy={p.y}
                r={active === i ? 6 : 4}
                className="bo-area-dot"
              />
            ))}
            {best.total > 0 && active === null && (
              <text className="bo-area-peak" x={best.x} y={best.y - 12} textAnchor="middle">
                {money(best.total)}
              </text>
            )}
            {points.map((p) => (
              <text key={p.date} className="bo-area-day" x={p.x} y={HEIGHT - 8} textAnchor="middle">
                {p.label}
              </text>
            ))}
          </svg>
          {/* One hit area per day, wider than the dot, also reachable with the keyboard. */}
          {points.map((p, i) => (
            <button
              key={p.date}
              type="button"
              className="bo-area-hit"
              style={{ left: p.x - step / 2, width: Math.max(step, 24) }}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              aria-label={`${fullDay.format(asDate(p.date))}: ${money(p.total)}, ${plural(p.orders, 'venta', 'ventas')}`}
            />
          ))}
          {current && (
            <div
              className="bo-area-tip"
              style={{
                left: Math.min(Math.max(current.x, 80), width - 80),
                // Above the point, or below it when the point is near the top.
                top: current.y < 90 ? current.y + 14 : current.y - 78,
              }}
              aria-hidden="true"
            >
              <span>{fullDay.format(asDate(current.date))}</span>
              <strong>{money(current.total)}</strong>
              <small>{plural(current.orders, 'venta', 'ventas')}</small>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
