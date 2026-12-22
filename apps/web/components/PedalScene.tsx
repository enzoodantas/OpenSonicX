'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useI18n } from './I18n';

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

const home = { pitch: 35, turn: -10 };

export function PedalScene({ expression, children }: { expression: number | null; children: ReactNode }) {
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
    <div className="qme-stage">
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
      />
      <span className="qme-body" data-home={view === home && !dragging} style={{ transform: `rotateX(${view.pitch}deg) rotateZ(${view.turn}deg)` }}>
        <span className="qme-case-front" />
        <span className="qme-case-left" />
        <span className="qme-case-right" />
        {children}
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
    </div>
  );
}
