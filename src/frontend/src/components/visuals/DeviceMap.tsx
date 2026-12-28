import React, { useMemo, useRef, useState } from 'react';
import { Button, Tooltip } from 'antd';
import { CompressOutlined, MinusOutlined, PlusOutlined } from '@ant-design/icons';
import type { Activity } from '../../lib/deployments';
import { ServerNode } from './ServerArt';

export interface MapNode {
  id: string;
  label: string;
  state: Activity;
  /** İpucunda görünen açıklama */
  detail: string;
}

export interface MapGroup {
  key: string;
  label: string;
  nodes: MapNode[];
}

const PER_GROUP = 36;
/** Sarmal yerleşimin adımı; komşu adlar birbirine binmeyecek kadar geniş */
const STEP = 42;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const Device: React.FC<{ node: MapNode; x: number; y: number; onSelect?: (id: string) => void }> = ({ node, x, y, onSelect }) => (
  <Tooltip title={`${node.label}: ${node.detail}`}>
    <g
      className="map-node"
      data-state={node.state}
      transform={`translate(${x} ${y})`}
      {...(onSelect && {
        role: 'button',
        tabIndex: 0,
        'aria-label': `${node.label}, ${node.detail}`,
        onClick: () => onSelect(node.id),
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          onSelect(node.id);
        },
      })}
    >
      <circle className="map-disc" r="21" />
      <rect className="map-monitor" x="-11" y="-10" width="22" height="15" rx="2" />
      <path className="map-stand" d="M0 5v4M-5 10H5" />
      <circle className="map-led" cx="15" cy="-15" r="4.5" />
      <text y="34">{node.label.length > 14 ? `${node.label.slice(0, 7)}…${node.label.slice(-5)}` : node.label}</text>
    </g>
  </Tooltip>
);

interface Props {
  groups: MapGroup[];
  onSelect?: (id: string) => void;
  /** Bir gruptaki kayıtların hepsi sığmadığında çağrılır */
  onOpenGroup?: (key: string) => void;
  height?: number;
}

/**
 * Sunucu ile bilgisayarlar arasındaki mantıksal bağlantı. Fiziksel ağ yerleşimi değildir:
 * bilgisayarların konumu yalnızca gruplarını gösterir.
 */
export const DeviceMap: React.FC<Props> = ({ groups, onSelect, onOpenGroup, height = 560 }) => {
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const layout = useMemo(() => {
    const filled = groups.filter((g) => g.nodes.length > 0);
    // Tek grupta bilgisayarlar doğrudan sunucunun çevresine dizilir
    if (filled.length === 1 && filled[0].nodes.length <= 24) {
      const nodes = filled[0].nodes;
      const inner = nodes.length > 12 ? Math.ceil(nodes.length / 3) : nodes.length;
      const placed = nodes.map((node, i) => {
        const outer = i >= inner;
        const count = outer ? nodes.length - inner : inner;
        const angle = ((outer ? i - inner : i) / count) * 2 * Math.PI - Math.PI / 2 + (outer ? Math.PI / count : 0);
        const radius = outer ? 245 : 150;
        return { node, x: Math.cos(angle) * radius * 1.25, y: Math.sin(angle) * radius };
      });
      const [w, h] = nodes.length > 12 ? [360, 300] : [250, 205];
      return { box: { x: -w, y: -h, width: w * 2, height: h * 2 }, hubs: [], placed };
    }
    // Sunucu üstte, gruplar altında satırlar halinde
    const sizes = filled.map((g) => Math.sqrt(Math.min(g.nodes.length, PER_GROUP)) * STEP + 38);
    const perRow = filled.length <= 4 ? filled.length : Math.ceil(filled.length / 2);
    const hubs: { group: MapGroup; x: number; y: number; r: number }[] = [];
    let top = 110;
    let widest = 0;
    for (let row = 0; row * perRow < filled.length; row++) {
      const range = sizes.slice(row * perRow, (row + 1) * perRow);
      const biggest = Math.max(...range);
      const width = range.reduce((sum, r) => sum + r * 2, 0) + (range.length - 1) * 40;
      widest = Math.max(widest, width);
      let x = -width / 2;
      range.forEach((r, i) => {
        hubs.push({ group: filled[row * perRow + i], x: x + r, y: top + biggest, r });
        x += r * 2 + 40;
      });
      top += biggest * 2 + 70;
    }
    const placed = hubs.flatMap(({ group, x, y }) =>
      group.nodes.slice(0, PER_GROUP).map((node, i) => {
        const radius = STEP * Math.sqrt(i + (group.nodes.length > 1 ? 0.4 : 0));
        return { node, x: x + Math.cos(i * GOLDEN) * radius, y: y + Math.sin(i * GOLDEN) * radius };
      }),
    );
    const width = Math.max(320, widest + 40);
    return { box: { x: -width / 2, y: -60, width, height: top - 10 }, hubs, placed };
  }, [groups]);

  const { box } = layout;

  const zoom = (factor: number) =>
    setView((v) => {
      const scale = Math.min(5, Math.max(0.5, v.scale * factor));
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const ratio = scale / v.scale;
      return { scale, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio };
    });

  const working = groups.some((g) => g.nodes.some((n) => n.state === 'downloading'));

  return (
    <div className="map" style={{ height }}>
      <svg
        ref={svg}
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        data-far={box.width / view.scale > 2000 || undefined}
        data-dragging={dragging || undefined}
        aria-label="Sunucu ve bilgisayarlar arasındaki bağlantılar"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          const dy = e.clientY - drag.current.y;
          // Küçük titremeler tıklama sayılsın
          if (!dragging && Math.hypot(dx, dy) < 5) return;
          if (!dragging) {
            setDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          const unit = Math.max(box.width / e.currentTarget.clientWidth, box.height / e.currentTarget.clientHeight);
          drag.current = { x: e.clientX, y: e.clientY };
          setView((v) => ({ ...v, x: v.x + dx * unit, y: v.y + dy * unit }));
        }}
        onPointerUp={() => {
          drag.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
          {layout.hubs.map(({ group, x, y }) => (
            <g key={group.key}>
              <path className="map-link map-link-hub" d={`M0 0L${x} ${y}`} />
              {group.nodes.some((n) => n.state === 'downloading') && <path className="map-packet" d={`M0 0L${x} ${y}`} />}
            </g>
          ))}
          {layout.hubs.map(({ group, x, y, r }) => (
            <g key={group.key}>
              <circle className="map-group" cx={x} cy={y} r={r} />
              <text className="map-group-label" x={x} y={y - r - 8}>{group.label} ({group.nodes.length})</text>
            </g>
          ))}
          {layout.hubs.length === 0 &&
            layout.placed.map(({ node, x, y }) => (
              <g key={node.id}>
                <path className="map-link" data-state={node.state} d={`M0 0L${x} ${y}`} />
                {node.state === 'downloading' && <path className="map-packet" d={`M0 0L${x} ${y}`} />}
              </g>
            ))}
          <ServerNode busy={working} />
          <text className="map-server-label" y="62">BİDADYU sunucusu</text>
          {layout.placed.map(({ node, x, y }) => (
            <Device key={node.id} node={node} x={x} y={y} onSelect={dragging ? undefined : onSelect} />
          ))}
          {layout.hubs.map(({ group, x, y, r }) =>
            group.nodes.length > PER_GROUP ? (
              <g
                key={group.key}
                className="map-more"
                transform={`translate(${x} ${y + r + 4})`}
                role="button"
                tabIndex={0}
                onClick={() => onOpenGroup?.(group.key)}
                onKeyDown={(e) => e.key === 'Enter' && onOpenGroup?.(group.key)}
              >
                <rect x="-62" y="-13" width="124" height="26" rx="13" />
                <text y="4">{group.nodes.length - PER_GROUP} tane daha</text>
              </g>
            ) : null,
          )}
        </g>
      </svg>
      <div className="map-tools">
        <Button aria-label="Yakınlaştır" icon={<PlusOutlined />} onClick={() => zoom(1.3)} />
        <Button aria-label="Uzaklaştır" icon={<MinusOutlined />} onClick={() => zoom(1 / 1.3)} />
        <Button aria-label="Görünümü sıfırla" icon={<CompressOutlined />} onClick={() => setView({ scale: 1, x: 0, y: 0 })} />
      </div>
    </div>
  );
};
