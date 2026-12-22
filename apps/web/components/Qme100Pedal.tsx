'use client';
import type { QmeSwitch } from '@pocket-master/core';
import { PedalScene } from './PedalScene';

/** Original CSS 3D drawing. Moving the view never changes a pedal setting. */
const keys = ['FX1', 'FX2', 'AMP', 'NR', 'CAB', 'EQ', 'MOD', 'DLY', 'RVB'] as const;
export function Qme100Pedal({ label, pulse, switches, expression }: { label: string; pulse: number; expression: number | null; switches: Partial<Record<QmeSwitch, boolean>> }) {
  return (
    <PedalScene expression={expression}>
      <span className="qme-face" aria-hidden="true">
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
      </span>
    </PedalScene>
  );
}
