'use client';

import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  Cell,
} from 'recharts';

// ── Theme-reactive palette ─────────────────────────────────────
// Recharts emits SVG <stroke>/<fill> attributes which don't accept
// CSS var() — we read the active theme's tokens at mount and pass
// concrete hex strings into the chart props.

type Palette = {
  ink: string;
  inkFaded: string;
  cool: string;     // primary line / paid bar
  warm: string;     // negative / share bar
  accent: string;   // active dot
  positive: string; // utilities / settled
  bgTinted: string;
  border: string;
  // category palette
  cat: Record<string, string>;
};

const HERITAGE: Palette = {
  ink: '#112341',
  inkFaded: '#7A8DA3',
  cool: '#1B3358',
  warm: '#C5392E',
  accent: '#E58020',
  positive: '#1F6E66',
  bgTinted: '#F1E9DA',
  border: 'rgb(27 51 88 / 0.16)',
  cat: {
    food: '#C5392E',
    transport: '#E58020',
    lodging: '#1B3358',
    utilities: '#1F6E66',
    entertainment: '#8B5C7E',
    other: '#7A8DA3',
  },
};

function readVar(name: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || '';
}

function useChartPalette(): Palette {
  // SSR / first paint: heritage values. useEffect re-reads on mount so
  // we pick up whichever theme is actually active on <html data-theme=…>.
  const [palette, setPalette] = useState<Palette>(HERITAGE);
  useEffect(() => {
    const ink = readVar('--t-text') || HERITAGE.ink;
    const inkFaded = readVar('--t-text-muted') || HERITAGE.inkFaded;
    const cool = readVar('--t-accent-cool') || HERITAGE.cool;
    const warm = readVar('--t-accent-warm') || HERITAGE.warm;
    const accent = readVar('--t-accent') || HERITAGE.accent;
    const positive = readVar('--t-positive') || HERITAGE.positive;
    const bgTinted = readVar('--t-bg-tinted') || HERITAGE.bgTinted;
    const border = readVar('--t-border') || HERITAGE.border;
    setPalette({
      ink,
      inkFaded,
      cool,
      warm,
      accent,
      positive,
      bgTinted,
      border,
      cat: {
        food: warm,
        transport: accent,
        lodging: cool,
        utilities: positive,
        entertainment: '#8B5C7E',
        other: inkFaded,
      },
    });
  }, []);
  return palette;
}

function tooltipStyle(p: Palette) {
  return {
    background: p.bgTinted,
    border: `1px solid ${p.border}`,
    borderRadius: 4,
    fontFamily: 'inherit',
    fontSize: 13,
    color: p.ink,
  };
}

export function MonthlyTrend({
  data,
  symbol,
}: {
  data: { month: string; total: number }[];
  symbol: string;
}) {
  const p = useChartPalette();
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 16, right: 16, left: -8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 4" stroke={p.inkFaded} opacity={0.25} />
          <XAxis dataKey="month" tick={{ fill: p.inkFaded, fontSize: 12 }} stroke={p.inkFaded} />
          <YAxis tick={{ fill: p.inkFaded, fontSize: 12 }} stroke={p.inkFaded} />
          <Tooltip
            contentStyle={tooltipStyle(p)}
            formatter={(v) => [`${symbol} ${Number(v).toFixed(2)}`, 'spent']}
          />
          <Line
            type="monotone"
            dataKey="total"
            stroke={p.cool}
            strokeWidth={2.5}
            dot={{ fill: p.cool, r: 4 }}
            activeDot={{ r: 6, fill: p.accent }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryBars({
  data,
  symbol,
}: {
  data: { category: string; total: number }[];
  symbol: string;
}) {
  const p = useChartPalette();
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid horizontal={false} strokeDasharray="3 4" stroke={p.inkFaded} opacity={0.25} />
          <XAxis type="number" tick={{ fill: p.inkFaded, fontSize: 12 }} stroke={p.inkFaded} />
          <YAxis
            dataKey="category"
            type="category"
            width={88}
            tick={{ fill: p.ink, fontSize: 13 }}
            stroke={p.inkFaded}
          />
          <Tooltip
            contentStyle={tooltipStyle(p)}
            formatter={(v) => [`${symbol} ${Number(v).toFixed(2)}`, 'spent']}
          />
          <Bar dataKey="total" radius={[0, 4, 4, 0]}>
            {data.map((d) => (
              <Cell key={d.category} fill={p.cat[d.category] ?? p.accent} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PaidVsShare({
  data,
  symbol,
}: {
  data: { name: string; paid: number; share: number }[];
  symbol: string;
}) {
  const p = useChartPalette();
  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 16, right: 16, left: -8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 4" stroke={p.inkFaded} opacity={0.25} />
          <XAxis dataKey="name" tick={{ fill: p.ink, fontSize: 12 }} stroke={p.inkFaded} />
          <YAxis tick={{ fill: p.inkFaded, fontSize: 12 }} stroke={p.inkFaded} />
          <Tooltip
            contentStyle={tooltipStyle(p)}
            formatter={(v, name) => [`${symbol} ${Number(v).toFixed(2)}`, String(name)]}
          />
          <Bar dataKey="paid" fill={p.cool} radius={[3, 3, 0, 0]} />
          <Bar dataKey="share" fill={p.warm} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
