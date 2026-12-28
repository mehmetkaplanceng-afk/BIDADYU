import React, { useState } from 'react';
import { Tooltip } from 'antd';

export interface Slice {
  key: string;
  label: string;
  value: number;
  /** CSS değişkeni, örneğin var(--ok) */
  color: string;
  href?: string;
}

const RADIUS = 42;
const LENGTH = 2 * Math.PI * RADIUS;
const GAP = 2.5;

const percent = (value: number, total: number) => (total ? `%${Math.round((value / total) * 100)}` : '%0');

/** Halka ve değerleri yazan açıklama; açıklama aynı zamanda grafiğin metin karşılığıdır. */
export const Donut: React.FC<{ slices: Slice[]; unit: string }> = ({ slices, unit }) => {
  const [hovered, setHovered] = useState<string | null>(null);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const visible = slices.filter((s) => s.value > 0);
  const active = slices.find((s) => s.key === hovered);
  const gap = visible.length > 1 ? GAP : 0;
  let start = 0;

  return (
    <div className="donut">
      <svg viewBox="0 0 110 110" aria-hidden="true">
        <circle className="donut-track" cx="55" cy="55" r={RADIUS} />
        <g transform="rotate(-90 55 55)">
          {visible.map((s) => {
            const length = (s.value / total) * LENGTH;
            const offset = -start;
            start += length;
            return (
              <Tooltip key={s.key} title={`${s.label}: ${s.value} ${unit} (${percent(s.value, total)})`}>
                <circle
                  className="donut-slice"
                  data-dim={(hovered && hovered !== s.key) || undefined}
                  cx="55"
                  cy="55"
                  r={RADIUS}
                  stroke={s.color}
                  strokeDasharray={`${Math.max(1, length - gap)} ${LENGTH}`}
                  strokeDashoffset={offset}
                  onMouseEnter={() => setHovered(s.key)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => s.href && (window.location.hash = s.href)}
                  style={{ cursor: s.href ? 'pointer' : undefined }}
                />
              </Tooltip>
            );
          })}
        </g>
        <text x="55" y="55" className="donut-total">{active ? active.value : total}</text>
        <text x="55" y="69" className="donut-unit">{active ? active.label : unit}</text>
      </svg>
      <ul className="legend">
        {slices.map((s) => {
          const content = (
            <>
              <i style={{ background: s.color }} />
              <span>{s.label}</span>
              <b className="num">{s.value}</b>
              <small className="num">{percent(s.value, total)}</small>
            </>
          );
          return (
            <li key={s.key} onMouseEnter={() => setHovered(s.key)} onMouseLeave={() => setHovered(null)}>
              {s.href ? <a href={s.href}>{content}</a> : <span>{content}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export interface Bar {
  key: string;
  label: string;
  value: number;
  href?: string;
}

/** Tek renkli yatay çubuklar: yalnızca büyüklük karşılaştırılır. */
export const Bars: React.FC<{ bars: Bar[]; unit: string }> = ({ bars, unit }) => {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <ul className="bars">
      {bars.map((b) => {
        const content = (
          <>
            <span className="bars-label">{b.label}</span>
            <span className="bars-track"><i style={{ width: `${(b.value / max) * 100}%` }} /></span>
            <b className="num">{b.value}</b>
          </>
        );
        return (
          <Tooltip key={b.key} title={`${b.label}: ${b.value} ${unit}`}>
            <li>{b.href ? <a href={b.href}>{content}</a> : <span>{content}</span>}</li>
          </Tooltip>
        );
      })}
    </ul>
  );
};

/** Gün gün adetler */
export const Columns: React.FC<{ days: { date: Date; value: number }[]; unit: string }> = ({ days, unit }) => {
  const max = Math.max(1, ...days.map((d) => d.value));
  const short = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  return (
    <figure className="columns">
      <div className="columns-plot">
        <span className="columns-max num">{max}</span>
        {days.map((d) => (
          <Tooltip key={d.date.getTime()} title={`${d.date.toLocaleDateString('tr-TR', { dateStyle: 'full' })}: ${d.value} ${unit}`}>
            <span className="columns-hit" role="img" aria-label={`${short(d.date)}: ${d.value} ${unit}`}>
              <i style={{ height: `${(d.value / max) * 100}%` }} />
            </span>
          </Tooltip>
        ))}
      </div>
      <figcaption>
        <span>{short(days[0].date)}</span>
        <span>{short(days[days.length - 1].date)}</span>
      </figcaption>
    </figure>
  );
};
