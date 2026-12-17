import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Selection } from "./lib/analytics.ts";
import { day, ms, number, pct } from "./format.ts";
import { Icon } from "./Icon.tsx";

const metrics = [
  { label: "Observed requests", field: "requests", icon: "pulse", color: "#2563eb" },
  { label: "Error rate", field: "errorRate", icon: "rate", color: "#7248cf" },
  { label: "Failed requests", field: "errors", icon: "fail", color: "#dc414f" },
] as const;

export function Metrics({ selection }: { selection: Selection }) {
  return <section aria-label="Observed totals" className="metrics grid gap-4 md:grid-cols-3">
    {metrics.map(({ field, icon, label, color }) => {
      const value = selection.totals[field];
      return <div key={field} className="card metric">
        <div className="flex items-center gap-2 font-medium text-slate-600">
          <span className="metric-icon" style={{ color }}><Icon name={icon} size={18} /></span>{label}
        </div>
        <strong>{field === "errorRate" ? pct(value) : number(value!)}</strong>
        <div className="spark" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <AreaChart data={selection.trend} accessibilityLayer={false}>
              <Area type="linear" dataKey={field} stroke={color} strokeWidth={1.7}
                isAnimationActive={false} fill={color} fillOpacity={0.09}
                dot={selection.trend.length === 1} connectNulls={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>;
    })}
  </section>;
}

function Trend({ data, latency }: { data: Selection["trend"]; latency: boolean }) {
  const field = latency ? "medianP95" : "errorRate";
  const color = latency ? "#7652d4" : "#2365dc";
  const title = latency ? "Median reported P95" : "Error rate";
  const format = latency ? ms : pct;
  const valid = data.filter(row => row[field] !== null);
  return <section aria-label={title + " trend"} className="card chart">
    <div className="flex items-center justify-between gap-2">
      <h2><span className="series-dot" style={{ background: color }} />{title}</h2>
      <span className="text-xs text-slate-500">{latency ? "Milliseconds" : "% of requests"}</span>
    </div>
    <div className="plot">
      {!valid.length ? <p>No comparable daily measurements</p> :
        <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
          <AreaChart data={data} margin={{ left: 0, right: 14, top: 10, bottom: 0 }}>
            <defs><linearGradient id={field} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.18} />
              <stop offset="100%" stopColor={color} stopOpacity={0.015} />
            </linearGradient></defs>
            <CartesianGrid vertical={false} stroke="#dce3ec" strokeDasharray="3 4" />
            <XAxis dataKey="date" tickFormatter={day} tickMargin={10} minTickGap={24} interval="preserveStartEnd"
              axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "#586880" }} />
            <YAxis width={48} tickCount={5} axisLine={false} tickLine={false}
              tick={{ fontSize: 11, fill: "#586880" }}
              tickFormatter={(n: number) => latency ? number(n) : number(n) + "%"} />
            <Tooltip filterNull={false} cursor={{ stroke: "#94a3b8" }} isAnimationActive={false}
              content={({ active, label }) => {
                const point = data.find(d => d.date === label);
                if (!active || !point) return null;
                return <div className="chart-tip"><b>{day(point.date)}</b><br />
                  {title} · {point[field] === null ? "Unavailable" : format(point[field])}
                  {!latency && point.requests !== null &&
                    <div>{number(point.errors)} failed / {number(point.requests)} requests</div>}
                </div>;
              }} />
            <Area dataKey={field} name={title} type="linear" stroke={color} strokeWidth={2.4}
              fill={`url(#${field})`} isAnimationActive={false} connectNulls={false}
              activeDot={{ r: 5 }} dot={{ r: data.length < 10 ? 3 : 1.9, fill: color, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>}
    </div>
  </section>;
}

export function Trends({ data }: { data: Selection["trend"] }) {
  return <div className="grid gap-4 lg:grid-cols-2">
    <Trend data={data} latency={false} />
    <Trend data={data} latency />
  </div>;
}
