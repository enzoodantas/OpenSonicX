// Model IDs, parameter storage order and defaults checked against the QME-100
// editor V1.3.1. The six effects first appeared in firmware V1.3.0.

type Target = 'FX1' | 'FX2' | 'NR' | 'MOD' | 'DLY' | 'RVB';
export interface QmeEffect {
  name: string;
  code: number;
  blocks: readonly Target[];
  controls: readonly { id: number; name: string; initial: number; suffix: string; menu: Map<number, string> }[];
}
function model(name: string, code: number, blocks: Target[], controls: [string, number, (string | string[])?][]): QmeEffect {
  return {
    name,
    code,
    blocks,
    controls: controls.map(([label, initial, unit], id) => ({
      name: label,
      id,
      initial,
      suffix: typeof unit === 'string' ? unit : '',
      menu: new Map(Array.isArray(unit) ? unit.map((v, i) => [i, v] as const) : []),
    })),
  };
}
const toggle = ['Off', 'On'];
export const QME130_EFFECTS: readonly QmeEffect[] = [
  model(
    'Digi Octa',
    16777286,
    ['FX1', 'FX2'],
    [
      ['Hi Level', 50],
      ['Hi Pan', 0],
      ['Lo Level', 50],
      ['Lo Pan', 0],
      ['Tone', 50],
      ['Mix', 50],
      ['Output', 50],
    ],
  ),
  model(
    'Gate 3',
    33,
    ['NR'],
    [
      ['Threshold', 20],
      ['Ratio', 20],
      ['Attack', 20, 'ms'],
      ['Release', 200, 'ms'],
      ['Hold', 500, 'ms'],
    ],
  ),
  model(
    'Leslee',
    67108906,
    ['MOD'],
    [
      ['Mix', 50],
      ['Bass Speed', 0.25, 'Hz'],
      ['B. Intensity', 100],
      ['Horn Speed', 0.5, 'Hz'],
      ['H. Intensity', 100],
      ['Balance', 50],
      ['Pan', 50],
      ['Tone', 50],
      ['Bass Sync', 0, toggle],
      ['Horn Sync', 0, toggle],
    ],
  ),
  model(
    'Auto Swell',
    67108909,
    ['MOD'],
    [
      ['Attack', 1000, 'ms'],
      ['Curve', 0, ['Line', 'Exp', 'Log']],
    ],
  ),
  model(
    'Ice Delay',
    184549420,
    ['DLY'],
    [
      ['Mix', 20],
      ['Time', 500, 'ms'],
      ['Feedback', 20],
      ['Mod Rate', 1, 'Hz'],
      ['Mod Depth', 50],
      ['Phase Reverse', 2, ['None', 'Left', 'Right', 'Both']],
      ['Low Cut', 0, ['Off', '100Hz', '200Hz', '400Hz']],
      ['High Cut', 0, ['33kHz', '8kHz', '4kHz', '2kHz']],
      ['Level', 50],
      ['Sync', 0, toggle],
      ['Trail', 0, toggle],
    ],
  ),
  model(
    'Haze',
    201326613,
    ['RVB'],
    [
      ['Mix', 25],
      ['Pre Delay', 100, 'ms'],
      ['Decay', 90],
      ['Low Damp', 0],
      ['Hi Damp', 0],
      ['Mod', 100],
      ['Trail', 0, toggle],
    ],
  ),
];

export function qmeEffect(block: string, code: number) {
  return QME130_EFFECTS.find((item) => item.code === code && item.blocks.some((target) => target === block));
}

export function qmeTarget(block: string, code: number) {
  const effect = qmeEffect(block, code);
  const target = effect?.blocks.find((b) => b === block);
  if (!effect || !target) throw new RangeError('Unsupported Matribox II effect or block');
  return { effect, target };
}
