'use client';

import { useRef, useState } from 'react';
import { useI18n } from './I18n';

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/** Original CSS 3D drawing. Moving the view never changes a pedal setting. */
export function Qme100Pedal({ label }: { label: string }) {
  const { t } = useI18n();
  const [view, setView] = useState({ pitch: 35, turn: -10 });
  const drag = useRef<{ x: number; y: number; pitch: number; turn: number } | null>(null);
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
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, ...view };
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) rotate(d.pitch + (d.y - e.clientY) * 0.35, d.turn + (e.clientX - d.x) * 0.32);
      }}
      onClick={(e) => {
        if (e.detail === 0 || e.detail === 2) rotate(35, -10);
      }}
      onKeyDown={(e) => {
        if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        rotate(view.pitch + (e.key === 'ArrowUp' ? 5 : e.key === 'ArrowDown' ? -5 : 0), view.turn + (e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0));
      }}
    >
      <span className="qme-body" aria-hidden="true" style={{ transform: `rotateX(${view.pitch}deg) rotateZ(${view.turn}deg)` }}>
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
          {['FX1', 'FX2', 'AMP', 'NR', 'CAB', 'EQ', 'MOD', 'DLY', 'RVB'].map((k) => (
            <i key={k}>{k}</i>
          ))}
        </span>
        {['◀', '▶', 'CTRL'].map((text, i) => (
          <span key={text} className="qme-foot" style={{ left: `${9 + i * 23}%` }}>
            <i />
            {text}
          </span>
        ))}
        <span className="qme-tread">
          <i>SONICAKE</i>
        </span>
      </span>
    </button>
  );
}
