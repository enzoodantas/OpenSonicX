import { useCallback, useEffect, useRef, useState } from 'react';
import {
  QME100_COUNT,
  qmeBootIdentity,
  qmeReader,
  collapse,
  toHex,
  type MidiPort,
  type QmeGlobals,
  type QmeParameterChange,
  type QmeModelChange,
  type QmePreset,
  type QmeActivity,
  type QmeSwitch,
} from '@pocket-master/core';

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

type LiveState = {
  slot: number | null;
  audition?: { block: string; code: number };
  switches: Partial<Record<QmeSwitch, boolean>>;
  sent: Partial<Record<QmeSwitch, boolean>>;
  last: Exclude<QmeActivity, { type: 'preset' | 'expression' }> | null;
  pulse: number;
  expression: number | null;
  volumeSample: number | null;
};
const initial: LiveState = { slot: null, switches: {}, sent: {}, last: null, pulse: 0, expression: null, volumeSample: null };

export function useQmeLibrary(port: MidiPort) {
  const [live, setLive] = useState(initial);
  const activity = useCallback((event: QmeActivity) => {
    if (event.type === 'preset') {
      setLive({ ...initial, slot: event.slot });
      return;
    }
    if (event.type === 'expression') {
      setLive((prev) => {
        if (event.source === 'exp1') return { ...prev, expression: event.position };
        // A preset recall can emit a single VOL value even with VOL bypassed.
        // Wait for a change before treating these values as physical movement.
        if (prev.volumeSample === null) return { ...prev, volumeSample: event.position };
        if (prev.volumeSample === event.position) return prev;
        return { ...prev, volumeSample: event.position, expression: event.position };
      });
      return;
    }
    setLive((prev) => ({
      ...prev,
      ...(event.type === 'switch' && event.control === 'VOL' && !event.on ? { expression: null, volumeSample: null } : {}),
      switches: event.type === 'switch' ? { ...prev.switches, [event.control]: event.on } : prev.switches,
      last: event.type === 'ctrl' && prev.last?.type === 'switch' ? prev.last : event,
      pulse: prev.pulse + (event.type === 'ctrl' ? 1 : 0),
    }));
  }, []);
  const [drafts, setDrafts] = useState(new Map<QmePreset, (QmeParameterChange & { name: string; original: number })[]>());
  useEffect(() => {
    if (!drafts.size) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [drafts.size]);
  const [presets, setPresets] = useState<QmePreset[]>([]);
  const [firmware, setFirmware] = useState<string | null | undefined>(undefined);
  const [bootloader, setBootloader] = useState<ReturnType<typeof qmeBootIdentity> | 'unknown' | null>(null);
  const [received, setReceived] = useState('—');
  const [failed, setFailed] = useState<number | null>(null);
  const [reading, setReading] = useState(true);
  const reader = useRef<ReturnType<typeof qmeReader> | null>(null);
  const job = useRef<AbortController | null>(null);

  const scan = useCallback(async (start: number) => {
    const link = reader.current;
    if (!link || job.current) return;
    const task = new AbortController();
    job.current = task;
    setFailed(null);
    setReading(true);

    let slot = start;
    try {
      if (start === 0) {
        setDrafts(new Map());
        setPresets([]);
        setFirmware(undefined);
        const version = await link.version().catch(() => null);
        if (job.current !== task) return;
        // Normal reads should never include a bootloader probe. Only check
        // after a failed application query and stop on any bootloader reply.
        if (version === null && !task.signal.aborted) {
          const frame = await link.bootIdentityFrame().catch(() => null);
          if (job.current !== task) return;
          if (frame) {
            try {
              setBootloader(qmeBootIdentity(frame));
            } catch {
              setBootloader('unknown');
            }
            return;
          }
        }
        setFirmware(version);
      }
      for (; slot < QME100_COUNT && !task.signal.aborted; slot++) {
        let preset: QmePreset;
        try {
          preset = await link.read(slot);
        } catch {
          // Allow late USB fragments to drain before retrying the same position once.
          await pause(250);
          if (task.signal.aborted) break;
          preset = await link.read(slot);
        }
        if (task.signal.aborted) break;
        setPresets((prev) => [...prev, preset]);
        if (slot + 1 < QME100_COUNT) await pause(45);
      }
    } catch {
      if (!task.signal.aborted) setFailed(slot);
    } finally {
      if (job.current === task) {
        job.current = null;
        setReading(false);
      }
    }
  }, []);

  useEffect(() => {
    setBootloader(null);
    setReceived('—');
    setFirmware(undefined);
    setReading(true);
    setPresets([]);
    setLive(initial);
    const link = qmeReader(
      port,
      (bytes) => setReceived(toHex(bytes)),
      (event, frame) => {
        if (frame?.[0] === 0xf0) setReceived(`SysEx · ${toHex(collapse(frame.subarray(13, 25)))}`);
        activity(event);
      },
    );
    reader.current = link;
    // Delay until after the initial mount, including React's development remount.
    const firstRead = setTimeout(() => void scan(0), 0);
    return () => {
      clearTimeout(firstRead);
      job.current?.abort();
      job.current = null;
      reader.current = null;
      link.close();
    };
  }, [port, scan, activity]);

  async function audition(firmware: string, slot: number, block: string, code: number, channel: number) {
    const link = reader.current;
    if (!link || job.current || reading) throw new Error('QME-100 unavailable');
    await link.audition(firmware, slot, block, code, channel);
    setLive({ ...initial, slot, audition: { block, code } });
  }

  async function globals(edit?: { original: QmeGlobals; draft: QmeGlobals }) {
    const link = reader.current;
    if (!link || job.current || reading) throw new Error('QME-100 unavailable');
    return edit ? link.applyGlobals(edit.original, edit.draft) : link.globals();
  }

  async function previewParameters(preset: QmePreset) {
    const link = reader.current;
    if (!link || job.current || reading) throw Error('QME-100 unavailable');
    const send = await link.previewParameters(preset);
    // Starting live edits reloads the stored preset, including the original models.
    setLive((prev) => (prev.slot === preset.slot ? { ...initial, slot: preset.slot } : prev));
    return send;
  }
  async function saveParameters(preset: QmePreset, changes: QmeParameterChange[], model?: QmeModelChange) {
    const link = reader.current;
    if (!link || job.current || reading) throw Error('QME-100 unavailable');
    const saved = await link.saveParameters(preset, changes, model);
    if (reader.current !== link) throw Error('disconnected');
    setPresets((list) => list.map((p) => (p.slot === saved.slot ? saved : p)));
    setLive((prev) => (prev.slot === saved.slot ? { ...initial, slot: saved.slot } : prev));
    return saved;
  }

  function clearSent() {
    setLive((prev) => ({ ...prev, sent: {} }));
  }
  function commandSent(event: Extract<QmeActivity, { type: 'preset' | 'switch' }>) {
    if (event.type === 'preset') activity(event);
    else
      setLive((prev) => ({
        ...prev,
        ...(event.control === 'VOL' && !event.on ? { expression: null, volumeSample: null } : {}),
        sent: { ...prev.sent, [event.control]: event.on },
        switches: { ...prev.switches, [event.control]: undefined },
        last: prev.last?.type === 'switch' && prev.last.control === event.control ? null : prev.last,
      }));
  }
  return {
    drafts,
    setDrafts,
    previewParameters,
    saveParameters,
    globals,
    live,
    clearSent,
    commandSent,
    audition,
    bootloader,
    firmware,
    presets,
    reading,
    failed,
    received,
    stop: () => job.current?.abort(),
    scan,
  };
}
