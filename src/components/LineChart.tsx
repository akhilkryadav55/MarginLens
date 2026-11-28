import { useMemo, useState } from "react";
import type { DashboardMetrics } from "../types";
import { currency } from "../lib/format";

interface LineChartProps {
  points: DashboardMetrics["chart"];
}

export function LineChart({ points }: LineChartProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const width = 820;
  const height = 260;
  const left = 12;
  const right = 12;
  const top = 18;
  const bottom = 32;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const maximum = Math.max(1, ...points.flatMap((point) => [point.cost, point.revenue]));
  const x = (index: number) => left + (points.length <= 1 ? chartWidth / 2 : (index / (points.length - 1)) * chartWidth);
  const y = (value: number) => top + chartHeight - (value / maximum) * chartHeight;
  const costPath = useMemo(
    () => points.map((point, index) => (index === 0 ? "M " : "L ") + x(index).toFixed(1) + " " + y(point.cost).toFixed(1)).join(" "),
    [points, maximum],
  );
  const revenuePath = useMemo(
    () => points.map((point, index) => (index === 0 ? "M " : "L ") + x(index).toFixed(1) + " " + y(point.revenue).toFixed(1)).join(" "),
    [points, maximum],
  );
  const costArea = costPath + " L " + x(points.length - 1) + " " + (top + chartHeight) + " L " + x(0) + " " + (top + chartHeight) + " Z";
  const tickIndexes = [...new Set([0, Math.floor((points.length - 1) / 3), Math.floor(((points.length - 1) * 2) / 3), points.length - 1])];

  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <span><i className="legend-dot cost-dot" /> AI cost</span>
        <span><i className="legend-dot revenue-dot" /> daily recurring revenue</span>
      </div>
      <div className="chart-canvas">
        <svg
          viewBox={"0 0 " + width + " " + height}
          role="img"
          aria-label="Daily AI usage cost and recurring revenue chart"
          onMouseLeave={() => setHovered(null)}
          onMouseMove={(event) => {
            if (!points.length) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = (event.clientX - rect.left) / rect.width;
            const index = Math.round(Math.max(0, Math.min(1, ratio)) * (points.length - 1));
            setHovered(index);
          }}
        >
          <defs>
            <linearGradient id="chartGradient" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#c7f36a" stopOpacity=".42" />
              <stop offset="100%" stopColor="#c7f36a" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3].map((line) => {
            const yy = top + (chartHeight / 3) * line;
            return <line key={line} x1={left} x2={width - right} y1={yy} y2={yy} className="chart-grid-line" />;
          })}
          <path d={costArea} className="chart-area" />
          <path d={revenuePath} className="chart-line chart-line-revenue" />
          <path d={costPath} className="chart-line chart-line-cost" />
          {hovered !== null && points[hovered] && (
            <>
              <line x1={x(hovered)} x2={x(hovered)} y1={top} y2={top + chartHeight} className="chart-crosshair" />
              <circle cx={x(hovered)} cy={y(points[hovered].cost)} r="4" className="chart-point-cost" />
              <circle cx={x(hovered)} cy={y(points[hovered].revenue)} r="4" className="chart-point-revenue" />
            </>
          )}
          {tickIndexes.map((index) => (
            <text key={index} x={x(index)} y={height - 8} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} className="chart-x-label">
              {points[index]?.label}
            </text>
          ))}
        </svg>
        {hovered !== null && points[hovered] && (
          <div className="chart-tooltip" style={{ left: Math.max(6, Math.min(80, (hovered / Math.max(1, points.length - 1)) * 100)) + "%" }}>
            <span>{points[hovered].label}</span>
            <b><i className="legend-dot cost-dot" /> {currency(points[hovered].cost)}</b>
            <b><i className="legend-dot revenue-dot" /> {currency(points[hovered].revenue)}</b>
          </div>
        )}
      </div>
    </div>
  );
}
