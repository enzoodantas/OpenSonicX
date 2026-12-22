'use client';

import { useEffect, useRef, useState } from 'react';
import type { QmeSwitch } from '@pocket-master/core';
import { useI18n } from './I18n';

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

const home = { pitch: 35, turn: -10 };

/** Original CSS 3D drawing. Moving the view never changes a pedal setting. */
const keys = ['FX1', 'FX2', 'AMP', 'NR', 'CAB', 'EQ', 'MOD', 'DLY', 'RVB'] as const;
export function Qme100Pedal({ label, pulse, switches, expression }: { label: string; pulse: number; expression: number | null; switches: Partial<Record<QmeSwitch, boolean>> }) {
  const { t } = useI18n();
  const [view, setView] = useState(home);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (view === home || dragging) return;
    const timer = setTimeout(() => setView(home), 15000);
    return () => clearTimeout(timer);
  }, [view, dragging]);
  const drag = useRef<{ x: number; y: number; pitch: number; turn: number } | null>(null);
  function release() {
    drag.current = null;
    setDragging(false);
  }
  function rotate(pitch: number, turn: number) {
    setView({ pitch: clamp(pitch, 3, 60), turn: clamp(turn, -26, 26) });
  }
  return (
    <button
      className="qme-scene"
      type="button"
      aria-label={t('qme.rotate')}
      title={t('qme.rotate')}
      onPointerDown={(e) => {
        if (!e.isPrimary) return;
        setDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, ...view };
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onPointerMove={(e) => {
        const d = drag.current;
        if (e.isPrimary && d) rotate(d.pitch + (d.y - e.clientY) * 0.35, d.turn + (e.clientX - d.x) * 0.32);
      }}
      onClick={(e) => {
        if (e.detail === 0 || e.detail === 2) setView(home);
      }}
      onKeyDown={(e) => {
        if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        rotate(view.pitch + (e.key === 'ArrowUp' ? 5 : e.key === 'ArrowDown' ? -5 : 0), view.turn + (e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0));
      }}
    >
      <span className="qme-body" data-home={view === home && !dragging} aria-hidden="true" style={{ transform: `rotateX(${view.pitch}deg) rotateZ(${view.turn}deg)` }}>
        <span className="qme-case-front" />
        <span className="qme-case-left" />
        <span className="qme-case-right" />
        <span className="qme-brand">MATRIBOX II</span>
        <span className="qme-brand qme-logo">SONICAKE</span>
        <span className="qme-lcd">
          <b>{label}</b>
          <span>
            {['#ea644f', '#e2b936', '#a379ff', '#2388fe', '#39bdc6', '#d75394'].map((color) => (
              <i key={color} style={{ background: color }} />
            ))}
          </span>
        </span>
        {['MASTER', 'PARA'].map((name, i) => (
          <span key={name} className="qme-pot" style={{ left: i ? '61%' : '6%' }}>
            <i />
            {name}
          </span>
        ))}
        {[23, 34, 45].map((x) => (
          <span key={x} className="qme-pot qme-mini" style={{ left: `${x}%` }}>
            <i />
          </span>
        ))}
        <span className="qme-keys">
          {keys.map((k) => (
            <i key={k} data-on={switches[k]}>
              {k}
            </i>
          ))}
        </span>
        {['◀', '▶', 'CTRL'].map((text, i) => (
          <span key={text} className="qme-foot" style={{ left: `${9 + i * 23}%` }}>
            <i key={text === 'CTRL' ? pulse : 0} className={text === 'CTRL' && pulse ? 'qme-press' : undefined} />
            {text}
          </span>
        ))}
        <span className="qme-exp-base">
          <span className="qme-exp-axle" />
          <span className="qme-tread" data-resting={expression === null} style={{ transform: `translateZ(5.2cqw) rotateX(${expression === null ? 0 : (expression - 50) / 5}deg)` }}>
            <span className="qme-tread-edge" />
            <span className="qme-tread-pad">
              <i>SONICAKE</i>
            </span>
          </span>
        </span>
      </span>
    </button>
  );
}
