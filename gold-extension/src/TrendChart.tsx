import { useEffect, useRef, useState } from "react";
import type { HistoryPoint, HoldingTransaction } from "./types";
import { amount, shortDate, shortTime } from "./format";
import { DAY_MS, chinaDayStart } from "./quoteMetrics";
import { MINUTE } from "./history";

export type Period = "hour" | "day" | "week" | "month";
export function timeRange(period: Period, now: number) {
  const day = chinaDayStart(now);
  if (period === "hour") return [now - 60 * MINUTE, now];
  if (period === "day") return [day, day + DAY_MS];
  return [day - (period === "week" ? 6 : 29) * DAY_MS, now];
}

interface Guide {
  label: string;
  price: number;
}
interface Series {
  points: HistoryPoint[];
  comparison?: HistoryPoint[];
  trades?: HoldingTransaction[];
  guides?: Guide[];
  range?: number[];
  daily?: boolean;
  mini?: boolean;
  falling?: boolean;
}

// Canvas stays at device resolution. All coordinates and marks come from the sampled data.
function paint(canvas: HTMLCanvasElement, series: Series) {
  const { points, comparison, mini, daily, guides = [], trades = [] } = series;
  const detailedSince = chinaDayStart(Date.now()) - 6 * DAY_MS;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const scale = window.devicePixelRatio || 1;
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  const palette = getComputedStyle(canvas);
  const token = (key: string) => palette.getPropertyValue("--" + key).trim();
  const gold = token(series.falling && mini ? "down" : "chart");
  const muted = token("muted");
  const left = mini ? 1 : 42,
    right = mini ? w - 3 : w - 10,
    top = mini ? 5 : 16,
    bottom = mini ? h - 1 : h - 29;
  const [start, end] = series.range ?? [points[0].time, points.at(-1)!.time];
  const x = (t: number) => left + ((t - start) / (end - start || 1)) * (right - left);
  const prices = [...points, ...(comparison ?? []), ...guides, ...trades].map((p) => p.price);
  let low = Math.min(...prices),
    high = Math.max(...prices);
  const pad = (high - low || Math.max(high * 0.001, 0.1)) * (mini ? 0.05 : 0.13);
  low -= pad;
  high += pad;
  const y = (p: number) => bottom - ((p - low) / (high - low)) * (bottom - top);
  ctx.font = "12px Segoe UI, Microsoft YaHei, sans-serif";
  ctx.textBaseline = "middle";
  function rule(py: number, color: string) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.moveTo(left, py);
    ctx.lineTo(right, py);
    ctx.stroke();
  }
  if (!mini) {
    ctx.fillStyle = muted;
    for (let i = 0; i < 4; i++) {
      const ratio = i / 3;
      const price = low + (high - low) * ratio;
      const py = y(price);
      rule(py, token("line"));
      ctx.fillText(price.toFixed(high - low >= 10 ? 0 : 2), 0, py, left - 4);
      const t = start + (end - start) * ratio;
      const label =
        end - start > DAY_MS ? shortDate(t) : i === 3 && end - start === DAY_MS ? "24:00" : shortTime(t);
      ctx.fillText(label, Math.min(w - 34, x(t) - 16), h - 10);
    }
  }
  function drawLine(data: HistoryPoint[], ink: string, fill: boolean) {
    const stroke = new Path2D();
    let begin = 0;
    function close(last: number) {
      if (last === begin) {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(x(data[last].time), y(data[last].price), 2, 0, 2 * Math.PI);
        ctx.fill();
      } else if (fill) {
        const area = new Path2D();
        area.moveTo(x(data[begin].time), bottom);
        for (let j = begin; j <= last; j++) area.lineTo(x(data[j].time), y(data[j].price));
        area.lineTo(x(data[last].time), bottom);
        const fade = ctx.createLinearGradient(0, top, 0, bottom);
        fade.addColorStop(0, ink + "4d");
        fade.addColorStop(1, ink + "00");
        ctx.fillStyle = fade;
        ctx.fill(area);
      }
    }
    data.forEach((point, i) => {
      const gap = daily ? 1.5 * DAY_MS : (point.time < detailedSince ? 31 : 10) * MINUTE;
      if (!i || point.time - data[i - 1].time > gap) {
        if (i) close(i - 1);
        begin = i;
        stroke.moveTo(x(point.time), y(point.price));
      } else stroke.lineTo(x(point.time), y(point.price));
    });
    if (data.length) close(data.length - 1);
    ctx.strokeStyle = ink;
    ctx.lineJoin = "round";
    ctx.lineWidth = mini ? 1.65 : 2;
    ctx.stroke(stroke);
  }
  drawLine(points, gold, true);
  if (comparison) drawLine(comparison, token("blue"), false);
  const last = points.at(-1)!;
  if (mini) {
    if (w > 100) {
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(x(last.time), y(last.price), 3.5, 0, 2 * Math.PI);
      ctx.fill();
    }
    return;
  }
  const guideLabels: number[] = [];
  for (const guide of guides) {
    const py = y(guide.price);
    const cost = guide.label === "成本";
    const ink = cost ? muted : token("accent");
    ctx.setLineDash([5, 3]);
    rule(py, ink);
    ctx.setLineDash([]);
    if (!cost && guideLabels.some((y) => Math.abs(y - py) < 15)) continue;
    if (!cost) guideLabels.push(py);
    const text = guide.label + " " + amount(guide.price);
    ctx.fillStyle = ink;
    ctx.fillText(text, cost ? right - ctx.measureText(text).width : left + 4, py - 11);
  }
  const markers: { x: number; y: number }[] = [];
  for (const t of trades) {
    const buy = t.type === "buy",
      px = x(t.createdAt),
      py = y(t.price);
    ctx.fillStyle = token(buy ? "up" : "down");
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, 2 * Math.PI);
    ctx.fill();
    const cy = Math.min(bottom, Math.max(12, py + (buy ? 17 : -17)));
    if (markers.some((mark) => Math.abs(mark.x - px) < 23 && Math.abs(mark.y - cy) < 20)) continue;
    markers.push({ x: px, y: cy });
    ctx.beginPath();
    ctx.roundRect(px - 11, cy - 9, 22, 18, 7);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(buy ? "买" : "卖", px - 6, cy);
  }
  ctx.fillStyle = gold;
  const px = x(last.time),
    py = y(last.price);
  ctx.beginPath();
  ctx.arc(px, py, 4, 0, 2 * Math.PI);
  ctx.fill();
  const text = amount(last.price);
  const width = ctx.measureText(text).width + 10;
  const lx = Math.min(w - width, px + 3);
  const above = Math.max(0, py - 26);
  const overlapsTrade = markers.some(
    (mark) => mark.x >= lx - 11 && mark.x <= lx + width + 11 && Math.abs(mark.y - above - 10) < 20,
  );
  const ly = overlapsTrade && py + 27 < bottom ? py + 7 : above;
  ctx.fillStyle = token("accent");
  ctx.beginPath();
  ctx.roundRect(lx, ly, width, 19, 4);
  ctx.fill();
  ctx.fillStyle = token("onAccent");
  ctx.fillText(text, lx + 5, ly + 10);
}

export function TrendChart(props: Series) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState<HistoryPoint>();
  const { points, range, mini } = props;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !points.length) return;
    const render = () => paint(canvas, props);
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    render();
    return () => observer.disconnect();
  }, [props, points]);
  if (points.length < 2 && mini) return <span className="blank-chart" />;
  if (!points.length) return <div className="chart-empty">暂无采样记录，打开浏览器后逐步积累</div>;
  return (
    <div className={mini ? "spark" : "plot"}>
      <canvas
        ref={ref}
        role="img"
        aria-label="价格走势"
        onPointerLeave={() => setActive(undefined)}
        onPointerMove={(event) => {
          if (!range || mini) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          const time =
            range[0] + ((event.clientX - bounds.left - 42) / (bounds.width - 52)) * (range[1] - range[0]);
          const nearest = points.reduce((a, b) =>
            Math.abs(a.time - time) < Math.abs(b.time - time) ? a : b,
          );
          // Keep narrow clusters reachable without implying a quote in the middle of a long gap.
          const tolerance = (8 * (range[1] - range[0])) / (bounds.width - 52);
          setActive(Math.abs(nearest.time - time) <= Math.max(tolerance, MINUTE) ? nearest : undefined);
        }}
      />
      {points.length === 1 && !active && <output>仅有一个采样点</output>}
      {active && (
        <output>
          {shortDate(active.time)} {shortTime(active.time)}　{amount(active.price)}
        </output>
      )}
    </div>
  );
}
