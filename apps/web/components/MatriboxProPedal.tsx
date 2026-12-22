'use client';

import { useEffect, useRef, useState } from 'react';
import {
  MB_CC,
  MB_DRUM_GENRES,
  mbSwitch,
  MB_PRESET_COUNT,
  MB_QK_BPM,
  MB_QK_VOLUME,
  mbControlChange,
  mbFsCtrl,
  mbFsFunctionName,
  mbPresetLabel,
  type MbAssignments,
  type MbResolvedBlock,
} from '@pocket-master/core';
import type { Matribox } from '@/lib/useMatribox';
import { ccChannelOf } from '@/lib/matriboxGlobals';
import { PedalScene } from './PedalScene';
import { useI18n } from './I18n';

interface Props {
  mb: Matribox;
  current: number;
  chain: readonly MbResolvedBlock[];
  assignments: MbAssignments;
  onToggle: (slot: number, on: boolean) => void;
  onSelect: (slot: number) => void;
  onSettings: (tab: number) => void;
  onSave: () => void;
  onGlobals: () => void;
  onControls: () => void;
}

function parameter(chain: readonly MbResolvedBlock[], slot: number | null, id: number) {
  const param = chain.find((b) => b.slot === slot)?.params.find((p) => p.id === id);
  if (!param || param.max === param.min) return null;
  return (100 * (param.value - param.min)) / (param.max - param.min);
}

// EXP notices contain no position. Infer travel from the active assignment
// when the editor refreshes the buffer, including reversed heel/toe ranges.
function travel(chain: readonly MbResolvedBlock[], a: MbAssignments) {
  if (a.expressionMode !== 0 && a.expressionMode !== 1) return null;
  const start = a.expressionMode * 3;
  for (const entry of a.expression.slice(start, start + 3)) {
    const value = parameter(chain, entry.slot, entry.paramId);
    if (value === null || entry.min === entry.max) continue;
    const position = (100 * (value - entry.min)) / (entry.max - entry.min);
    if (Number.isFinite(position)) return Math.min(100, Math.max(0, position));
  }
  return null;
}

export function MatriboxProPedal({ mb, current, chain, assignments: a, onToggle, onSelect, onSettings, onGlobals, onControls, onSave }: Props) {
  const { lang } = useI18n();
  const [moving, setMoving] = useState(false);
  const [looper, setLooper] = useState(false);
  const { expressionIndicator } = mb;
  useEffect(() => {
    expressionIndicator.current = setMoving;
    return () => {
      expressionIndicator.current = null;
    };
  }, [expressionIndicator]);
  const pt = lang === 'pt';
  const mode = mb.globals?.general.currentMode;
  const bank = current - (current % 4);
  const channel = ccChannelOf(mb.globals) ?? 1;
  const load = (index: number) => {
    if (index < 0 || index >= MB_PRESET_COUNT || index === current) return;
    if (mb.edited && !window.confirm(pt ? 'Trocar de preset e descartar as edições pendentes?' : 'Change preset and discard unsaved edits?')) return;
    void mb.select(index);
  };
  const pressed = useRef<{ index: number; time: number } | null>(null);
  const targetsFor = (fn: number) => {
    const ctrl = mbFsCtrl(fn);
    const slots = ctrl !== null ? a.ctrl[ctrl] : fn >= 24 && fn < 36 ? [fn - 24] : [];
    return chain.filter((b) => slots?.includes(b.slot));
  };
  function toggle(blocks: readonly MbResolvedBlock[]) {
    for (const block of blocks) onToggle(block.slot, !block.on);
  }
  const run = (fn: number) => {
    const targets = targetsFor(fn);
    if (targets.length) return toggle(targets);
    if (!fn) return;
    if (fn === 5) {
      void mb
        .control(() => [mbControlChange(channel, MB_CC.looper, mbSwitch(!looper))])
        .then((ok) => {
          if (ok) setLooper(!looper);
        });
      return;
    }
    if (fn === 6 && mb.drum) return void mb.setDrum({ playing: !mb.drum.playing });
    if ((fn === 18 || fn === 19) && mb.drum) {
      const count = MB_DRUM_GENRES[mb.drum.genre]?.count;
      if (count) return void mb.setDrum({ pattern: (mb.drum.pattern + (fn === 18 ? 1 : -1) + count) % count });
    }
    if (fn === 20) {
      void mb.control(() => [mbControlChange(channel, MB_CC.exp1Mode, mbSwitch(a.expressionMode === 0))]);
      return;
    }
    if (fn === 7) return void mb.setTuner(!mb.tuner);
    if (fn === 8) return void mb.control(() => [mbControlChange(channel, MB_CC.tapTempo, 127)]);
    if (fn === 9 || fn === 10) return load(current + (fn === 9 ? 4 : -4));
    if (fn === 11 || fn === 12) return load(current + (fn === 11 ? 1 : -1));
    if (fn >= 13 && fn <= 16) return load(bank + fn - 13);
    if (fn === 23 && mode !== undefined) return void mb.setGlobal('currentMode', 1 - mode);
    if (fn === 6 || fn === 18 || fn === 19) return onControls();
    onSettings(5);
  };
  const preset = mode === 1;
  const label = mbPresetLabel(current);
  return (
    <div className="mb-pro" data-moving={moving}>
      <PedalScene expression={travel(chain, a)}>
        <span className="qme-brand">
          MATRIBOX II <b>PRO</b>
        </span>
        <span className="pro-lcd">
          <span className="pro-info">
            {mode === undefined ? '—' : preset ? 'PRESET' : 'STOMP'} · {a.tempo} BPM · VOL {a.volume}
          </span>
          <span className="pro-chain">
            {chain.map((b) => (
              <button key={b.slot} type="button" aria-label={`3D · ${b.module} ${b.position}`} title={b.model?.name ?? b.module} data-on={b.on} onClick={() => onSelect(b.slot)}>
                {b.module.slice(0, 3)}
              </button>
            ))}
          </span>
          <b>
            {label} {mb.unit?.preset.name}
          </b>
          <span className="pro-meters">
            {a.quickKnobs.map((k) => {
              const value = k.target === MB_QK_BPM ? (a.tempo - 40) / 2.6 : k.target === MB_QK_VOLUME ? a.volume : parameter(chain, k.target, k.paramId);
              return (
                <em key={k.knob}>
                  <i style={{ width: `${value ?? 0}%` }} />
                </em>
              );
            })}
          </span>
        </span>
        {['MENU', 'MASTER'].map((name, i) => (
          <span key={name} className="qme-pot" style={{ left: i ? '60%' : '40%' }}>
            <b>{name}</b>
            <i />
          </span>
        ))}
        {a.quickKnobs.map((k) => (
          <button
            key={k.knob}
            type="button"
            className="qme-pot qme-mini"
            aria-label={`3D · Quick ${k.knob + 1}`}
            style={{ left: `${6 + k.knob * 8}%` }}
            onClick={() => (k.target !== null && k.target < 12 ? onSelect(k.target) : onSettings(4))}
          >
            <i />
          </button>
        ))}
        <span className="pro-buttons pro-upper">
          <button type="button" onClick={() => onSettings(0)}>
            CTRL
          </button>
          <button className="pro-exp" type="button" onClick={() => onSettings(a.expressionMode === 1 ? 2 : 1)}>
            EXP {a.expressionMode === 1 ? 'B' : 'A'}
          </button>
        </span>
        <span className="pro-buttons pro-lower">
          <button type="button" onClick={() => onSettings(5)}>
            MENU
          </button>
          <button type="button" onClick={() => document.querySelector('.mb-snake')?.scrollIntoView({ block: 'center' })}>
            EFFECTS
          </button>
          <button type="button" disabled={mb.locked} onClick={onSave}>
            SAVE
          </button>
          <button type="button" onClick={onControls}>
            DRUM
          </button>
          <button type="button" onClick={onGlobals}>
            GLOBAL
          </button>
        </span>
        <span className="pro-bank">−　 BANK　 +</span>
        <button className="pro-mode" type="button" disabled={mb.locked || mode === undefined} onClick={() => run(23)} aria-label="3D · FS Mode">
          FS MODE
        </button>
        {!preset &&
          mode !== undefined &&
          a.combos.map(
            (fn, i) =>
              fn !== 0 && (
                <button className="pro-pair" type="button" key={i} disabled={mb.locked} style={{ left: `${15 + i * 17.5}%` }} onClick={() => run(fn)} title={mbFsFunctionName(fn)}>
                  {'ABC'[i]}+{'BCD'[i]}
                </button>
              ),
          )}
        {[-4, 4].map((delta, i) => (
          <button
            key={delta}
            className="qme-foot pro-bank-fs"
            type="button"
            style={{ left: i ? '58.5%' : '41%' }}
            aria-label={`3D · Bank ${i ? '+' : '−'}`}
            disabled={mb.locked || current + delta < 0 || current + delta >= MB_PRESET_COUNT}
            onClick={() => load(current + delta)}
          >
            <i key={bank} className="pro-cap" />
          </button>
        ))}
        {a.footswitches.map((fs, i) => {
          const targets = preset ? chain.filter((b) => current === bank + i && a.presetCtrl.includes(b.slot)) : targetsFor(fs.press);
          const on = preset
            ? current === bank + i
            : targets.length
              ? targets.every((b) => b.on)
              : (fs.press === 7 && mb.tuner) || (fs.press === 6 && !!mb.drum?.playing) || (fs.press === 5 && looper) || (fs.press === 20 && a.expressionMode === 1);
          const action = preset ? mbPresetLabel(bank + i) : mbFsFunctionName(fs.press);
          const letter = 'ABCD'[i];
          const press = (time: number, pointer: boolean) => {
            const held = pointer && pressed.current?.index === i && time - pressed.current.time >= 600;
            pressed.current = null;
            if (!preset) return run(held && fs.hold ? fs.hold : fs.press);
            if (current !== bank + i) return load(bank + i);
            toggle(targets);
          };
          return (
            <button
              key={i}
              type="button"
              className="qme-foot pro-switch"
              style={{ left: `${6 + i * 17.5}%` }}
              aria-label={`3D · ${letter} · ${action}`}
              aria-pressed={on}
              title={!preset && fs.hold ? `${action} · ${pt ? 'Segurar' : 'Hold'}: ${mbFsFunctionName(fs.hold)}` : action}
              disabled={mb.locked || mode === undefined || (!preset && !fs.press && !fs.hold)}
              onPointerDown={(e) => {
                pressed.current = { index: i, time: e.timeStamp };
              }}
              onPointerCancel={() => {
                pressed.current = null;
              }}
              onClick={(e) => press(e.timeStamp, e.detail > 0)}
            >
              {letter}
              <i className="pro-cap" key={`${current}-${targets.map((b) => Number(b.on)).join('')}-${on}`} />
            </button>
          );
        })}
      </PedalScene>
    </div>
  );
}
