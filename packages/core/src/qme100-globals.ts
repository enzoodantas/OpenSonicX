// QME-100 1.3.0 system reply. General values are signed 16-bit fields in
// 0x1007. The 0x1004 EQ table uses float32 words, including two unused shelves.
function general(id: number, offset: number, min = 0, max = 1) {
  return { id, offset, min, max, step: 1, eq: false };
}
function eq(id: number, min: number, max: number, step = 1) {
  return { id, offset: 114 + id * 4, min, max, step, eq: true };
}
const frequency = (id: number) => eq(id, 20, 20000);
const width = (id: number) => eq(id, 0.1, 10, 0.01);
const gain = (id: number) => eq(id, -20, 20, 0.1);

export const QME_GLOBALS = {
  inputLevel: general(1, 10, -20, 20),
  inputMode: general(2, 12, 0, 2),
  noCabL: general(3, 14),
  noCabR: general(4, 16),
  recLevel: general(5, 18, -20, 20),
  recL: general(6, 20),
  recR: general(7, 22),
  aux: general(8, 24),
  monitor: general(9, 26, -20, 20),
  eqOn: general(30, 64),
  level: eq(30, 0, 100),
  lowCut: eq(1, 19, 20000),
  highCut: eq(28, 20, 20001),
  freq1: frequency(8),
  q1: width(9),
  gain1: gain(10),
  freq2: frequency(12),
  q2: width(13),
  gain2: gain(14),
  freq3: frequency(16),
  q3: width(17),
  gain3: gain(18),
  freq4: frequency(20),
  q4: width(21),
  gain4: gain(22),
};
export type QmeGlobalKey = keyof typeof QME_GLOBALS;
export type QmeGlobals = Record<QmeGlobalKey, number>;
export const qmeGlobalKeys = Object.keys(QME_GLOBALS) as QmeGlobalKey[];

export function parseQmeGlobals(data: Uint8Array): QmeGlobals {
  if (data.length !== 814 || ![7, 16, 76, 0, 0, 3, 1, 0].every((v, i) => data[i] === v) || ![4, 16, 124, 0].every((v, i) => data[110 + i] === v)) throw new Error('Unsupported QME-100 system data');
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const values = {} as QmeGlobals;
  for (const key of qmeGlobalKeys) {
    const field = QME_GLOBALS[key];
    const value = field.eq ? view.getFloat32(field.offset, true) : view.getInt16(field.offset, true);
    if (!Number.isFinite(value) || value < field.min || value > field.max) throw new Error(`Invalid global setting: ${key}`);
    values[key] = Math.round(value * 100) / 100;
  }
  return values;
}

export function qmeGlobalRecord(key: QmeGlobalKey, value: number) {
  const field = QME_GLOBALS[key];
  if (!qmeGlobalKeys.includes(key) || !Number.isFinite(value) || value < field.min || value > field.max || Math.abs(value / field.step - Math.round(value / field.step)) > 0.00001)
    throw new RangeError('Invalid global change');
  const data = new Uint8Array(field.eq ? 12 : 8);
  const view = new DataView(data.buffer);
  data.set([field.eq ? 5 : 8, 16, data.length - 4, 0, field.id]);
  if (field.eq) view.setFloat32(8, value, true);
  else view.setInt16(6, value, true);
  return [...data];
}
