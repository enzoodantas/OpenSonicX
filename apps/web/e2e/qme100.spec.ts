import { test, expect } from '@playwright/test';
import { collapse, expand } from '../../../packages/core/src/frame.ts';
import { wireMidi } from './fixtures.ts';

const port = 'Matribox II MIDI 1';
const bootQuery = [240, 126, 72, 1, 247];

function versionPages(minor: number, patch: number, settings?: Uint8Array) {
  const data = settings ?? new Uint8Array(814);
  data.set([7, 16, 76, 0, patch, minor, 1, 0]);
  return Array.from({ length: 5 }, (_, i) => {
    const start = i * 185;
    return Uint8Array.of(240, 33, 37, 126, 71, 80, 45, 50, 18, 46, 6, start % 128, start >> 7, ...expand(data.subarray(start, start + 185)), 247);
  });
}

function savedSlot(slot: number, amp = 2) {
  const bytes = new Uint8Array(1200);
  bytes.set([0, 0, 4, 0, 1, 0]);
  bytes[6] = bytes[12] = bytes[104] = slot;
  bytes.set(new TextEncoder().encode(`Demo ${slot + 1}`), 28);
  for (let i = 0; i < 12; i++) {
    bytes[108 + i] = i;
    bytes.set([20, 0, 68, 0, i, 1, 15, 0, i, 0, 0, 0], 120 + i * 72);
  }
  bytes[120 + 2 * 72 + 8] = amp;
  new DataView(bytes.buffer).setFloat32(132 + 2 * 72 + 4, 6.5, true);
  return Array.from({ length: 7 }, (_, i) => {
    const start = i * 185;
    return Uint8Array.of(240, 33, 37, 126, 71, 80, 45, 50, 18, 48, 9, start % 128, start >> 7, ...expand(bytes.slice(start, start + 185)), 247);
  });
}

test('QME-100 preview, 3D rotation and catalog are local until a load is confirmed', async ({ page }) => {
  const changes: number[][] = [];
  const reads: number[] = [];
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        if (bytes[8] === 17 && bytes.length === 22) return versionPages(2, 1);
        if (bytes[8] !== 17 || bytes.length !== 46) {
          changes.push([...bytes]);
          return [];
        }
        const slot = collapse(bytes.subarray(13, -1))[6]!;
        reads.push(slot);
        return savedSlot(slot);
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  await expect(page.locator('.qme-saved h2')).toContainText('Demo 1');
  const firmware = page.locator('.qme-firmware');
  await expect(firmware.locator('summary code')).toHaveText('1.2.1');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Resume reading' }).click();
  await page.locator('.qme-list button').nth(1).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.qme-lcd b')).toHaveText('01B Demo 2');
  await expect(page.locator('.qme-fx')).toHaveCount(1);
  const model = page.locator('.qme-scene');
  await model.press('ArrowRight');
  await expect(page.locator('.qme-body')).toHaveAttribute('style', /rotateZ\(-5deg\)/);
  await model.press('Enter');
  await expect(page.locator('.qme-body')).toHaveAttribute('style', /rotateZ\(-10deg\)/);
  const loadCatalog = async (text: string) => page.locator('.qme-detail input').setInputFiles({ name: 'algorithm.xml', mimeType: 'application/xml', buffer: Buffer.from(text) });
  await loadCatalog('<bad>');
  await expect(page.locator('.qme-saved [role=alert]')).toBeVisible();
  await loadCatalog('<Root><Catalog Name="AMP"><Alg Code="2" Name="Demo amp"><Knob ID="1" idx="0" Name="Gain" Suffix="dB"/></Alg></Catalog></Root>');
  await expect(page.locator('.qme-saved .qme-params dd')).toHaveText('6.5 dB');
  await page.locator('.qme-heading select').selectOption('2');
  await expect(page.locator('.qme-fx input')).toHaveCount(0);
  await expect(page.locator('.qme-fx > .qme-row > .qme-load')).toBeDisabled();
  await firmware.locator('summary').click();
  await expect(firmware.locator('[accept=".json"]')).toBeDisabled();
  await firmware.locator('[accept=".bin"]').setInputFiles({ name: 'wrong.bin', mimeType: 'application/octet-stream', buffer: Buffer.from('other') });
  await expect(firmware.getByRole('alert')).toBeVisible();
  await page.locator('.qme-saved .qme-load').click();
  await page.locator('dialog[open]').getByText('Cancel').click();
  expect(changes).toEqual([]);
  expect(reads.length).toBeGreaterThan(1);
  await page.locator('.qme-saved .qme-load').click();
  await page.locator('dialog[open] .qme-load').click();
  await page.locator('.qme-blocks').getByRole('button', { name: 'AMP On' }).click();
  await expect
    .poll(() => changes)
    .toEqual([
      [177, 0, 0, 193, 1],
      [177, 50, 127],
    ]);
  await page.evaluate((name) => window.__midi.unplug(name), port);
  await expect(page.locator('.qme-grid')).toHaveCount(0);
});

test('QME-100 remembers model names, shows the preview separately and lets you drag a knob without sending MIDI', async ({ page }) => {
  const changes: number[][] = [];
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        if (bytes[8] === 17 && bytes.length === 22) return versionPages(3, 0);
        if (bytes[8] === 17) {
          const slot = collapse(bytes.subarray(13, -1))[6]!;
          return savedSlot(slot, slot === 0 ? 2 : 3);
        }
        changes.push([...bytes]);
        return [];
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  const open = (xml: string) => page.locator('.qme-detail input').setInputFiles({ name: 'algorithm.xml', mimeType: 'application/xml', buffer: Buffer.from(xml) });
  await open(`<Root>
    <Catalog Name="AMP"><Alg Code="2" Name="Brit 50"/><Alg Code="3" Name="Clean"/></Catalog>
    <Catalog Name="FX1"><Alg Code="0" Name="Drive"/></Catalog>
    <Catalog Name="NR"><Alg Code="5" Name="Gate"><Knob ID="0" Name="Threshold" Dmin="0" Dmax="100" step="1"/></Alg></Catalog>
  </Root>`);
  const chain = page.locator('.qme-chain');
  const switches = page.locator('.qme-blocks');
  await expect(chain.locator('[aria-label="AMP On"]')).toContainText('Brit 50');
  await open('<bad>');
  await expect(page.locator('.qme-saved [role=alert]')).toBeVisible();
  await page.reload();
  await expect(chain.locator('[aria-label="FX1 On"]')).toContainText('Drive');
  await expect(switches.getByRole('group', { name: 'NR' })).toContainText('Gate');
  await page.locator('.qme-list button').nth(1).click();
  await expect(chain.locator('[aria-label="AMP On"]')).toContainText('Clean');
  await expect(switches.getByRole('group', { name: 'AMP' })).toContainText('Brit 50');
  const nr = chain.locator('[aria-label="NR On"]');
  await nr.click();
  await expect(nr).toHaveAttribute('aria-pressed', 'true');
  const dial = page.getByRole('slider', { name: 'Threshold' });
  await expect(dial).toBeInViewport();
  const box = (await dial.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 44, { steps: 5 });
  await page.mouse.up();
  await expect(dial).toHaveAttribute('aria-valuenow', '20');
  await page.getByRole('button', { name: 'Reset edits' }).click();
  await expect(dial).toHaveAttribute('aria-valuenow', '0');
  expect(changes).toEqual([]);
});

test('1.3.0 models can be exported offline and require explicit confirmation to audition', async ({ page }) => {
  const changes: number[][] = [];
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        if (bytes[8] === 17 && bytes.length === 22) return versionPages(3, 0);
        if (bytes[8] === 17) return savedSlot(collapse(bytes.subarray(13, -1))[6]!);
        changes.push([...bytes]);
        if (bytes[8] !== 18) return [];
        const data = collapse(bytes.subarray(13, -1));
        if (data[0] === 8) return [bytes];
        return [Uint8Array.of(...bytes.slice(0, 9), 12, 0, 0, 0, ...expand([22, 0, 8, 0, 10, 0, 9, 10, ...data.slice(-4)]), 247)];
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  const fx = page.locator('.qme-fx');
  await expect(fx.locator('.qme-models button')).toHaveCount(6);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.qme-heading select').selectOption('1');
  await fx.locator('.qme-models button').filter({ hasText: 'Haze' }).click();
  await fx.locator('summary').click();
  await expect(fx.locator('dd').nth(1)).toHaveText('100 ms');
  const download = page.waitForEvent('download');
  await fx.getByText(/Export copy/).click();
  expect((await download).suggestedFilename()).toBe('01A-RVB-Haze-v130.prst');
  const preview = fx.locator(':scope > .qme-row > .qme-load');
  await expect(preview).toBeDisabled();
  await fx.getByRole('checkbox').check();
  await preview.click();
  await fx.locator('dialog[open]').getByText('Cancel').click();
  expect(changes).toEqual([]);
  await preview.click();
  await fx.locator('dialog[open] .qme-load').click();
  await expect(fx.getByRole('status')).toBeVisible();
  await expect.poll(() => changes.length).toBe(3);
  expect(changes[2]).toEqual([176, 56, 127]);
  await expect(page.locator('.qme-blocks').getByRole('group', { name: 'RVB' })).toContainText('Haze');
});

test('a failed version read keeps the library available and blocks live effects', async ({ page }) => {
  const writes: number[][] = [];
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        if (bytes[8] === 17 && bytes.length === 22) {
          const frames = versionPages(3, 0);
          return [frames[0]!, frames[0]!];
        }
        if (bytes.length === bootQuery.length && bootQuery.every((b, i) => bytes[i] === b)) return [];
        if (bytes[8] === 17 && bytes.length === 46) return savedSlot(collapse(bytes.subarray(13, -1))[6]!);
        writes.push([...bytes]);
        return [];
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  await expect(page.locator('.qme-firmware summary code')).toHaveText('unverified');
  await expect(page.locator('.qme-saved h2')).toContainText('Demo 1');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.qme-heading select').selectOption('1');
  await expect(page.locator('.qme-fx input')).toHaveCount(0);
  await expect(page.locator('.qme-fx > .qme-row > .qme-load')).toBeDisabled();
  await expect(page.locator('.qme-fx').getByText(/Export copy/)).toBeEnabled();
  expect(writes).toEqual([]);
});

for (const malformed of [false, true]) {
  test(`QME-100 update mode suspends reads and MIDI controls with a ${malformed ? 'truncated' : 'valid'} identity`, async ({ page }) => {
    const requests: number[][] = [];
    const reply = Buffer.from('f07e4801514d452d31303000000000000000000056312e302e30000000000000000000000b04f7', 'hex');
    await wireMidi(
      page,
      {
        [port]: async (bytes) => {
          requests.push([...bytes]);
          if (bytes.length === bootQuery.length && bootQuery.every((b, i) => bytes[i] === b)) return [malformed ? Uint8Array.of(240, 126, 72, 1, 247) : Uint8Array.from(reply)];
          return [];
        },
      },
      { plugged: [port], denials: 0 },
    );
    await page.goto('/');
    await expect(page.locator('.qme-boot')).toContainText(malformed ? 'Unrecognized bootloader reply' : 'QME-100 · Bootloader V1.0.0 · 180 B');
    await expect(page.locator('.qme-library, .qme-grid, .qme-heading select')).toHaveCount(0);
    expect(requests).toEqual([[240, 33, 37, 126, 71, 80, 45, 50, 17, 4, 0, 0, 0, 0, 6, 1, 0, 0, 0, 0, 0, 247], bootQuery]);
    await page.evaluate((name) => window.__midi.unplug(name), port);
    await expect(page.locator('.qme-boot')).toHaveCount(0);
  });
}

test('live effect events animate CTRL without changing another saved preset or sending MIDI', async ({ page }) => {
  const writes: number[][] = [];
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        if (bytes[8] === 17 && bytes.length === 22) return versionPages(3, 0);
        if (bytes[8] === 17 && bytes.length === 46) return savedSlot(collapse(bytes.subarray(13, -1))[6]!);
        writes.push([...bytes]);
        return [];
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  await expect(page.locator('.qme-list button').nth(1)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.qme-fx > .qme-row h2')).toContainText('Firmware highlights');
  await expect(page.locator('.qme-fx-intro')).toBeVisible();
  const notify = (bytes: number[]) => page.evaluate(({ port, bytes }) => window.__midi.receive(port, bytes), { port, bytes });
  const off = [240, 33, 37, 126, 71, 80, 45, 50, 18, 8, 0, 0, 0, ...expand([21, 0, 4, 0, 9, 0, 0, 0]), 247];
  const ctrl = (on: number) => [240, 33, 37, 126, 71, 80, 45, 50, 18, 12, 0, 0, 0, ...expand([15, 0, 8, 0, 0, on, 0, 0, 0, 2, 0, 0]), 247];
  await notify(off);
  await notify(ctrl(0));
  await expect(page.locator('.qme-live')).toContainText('DLY · Off');
  await expect(page.locator('.qme-keys i').filter({ hasText: 'DLY' })).toHaveAttribute('data-on', 'false');
  const foot = page.locator('.qme-foot').filter({ hasText: 'CTRL' }).locator('i');
  await expect(foot).toHaveClass('qme-press');
  await expect(page.locator('.qme-chain [aria-label="DLY Off"]')).toHaveCount(1);
  await expect(page.locator('.qme-blocks [aria-label="DLY Off"]')).toHaveAttribute('aria-pressed', 'true');
  const before = await foot.elementHandle();
  await notify([176, 55, 127]);
  await notify(ctrl(1));
  await expect(page.locator('.qme-live')).toContainText('DLY · On');
  expect(await before!.evaluate((el) => el.isConnected)).toBe(false);
  await page.locator('.qme-list button').nth(1).click();
  await notify(off);
  await expect(page.locator('.qme-live')).toContainText('DLY · Off');
  await expect(page.locator('.qme-chain [aria-label="DLY On"]')).toHaveCount(1);
  const volume = [240, 33, 37, 126, 71, 80, 45, 50, 18, 16, 0, 0, 0, ...expand([5, 0, 12, 0, 11, 0, 73, 64, 0, 0, 0, 0, 0, 0, 200, 66]), 247];
  const heel = [...volume.slice(0, -9), ...expand([0, 0, 0, 0]), 247];
  await notify(heel);
  await notify(volume);
  const expression = page.locator('.qme-tread');
  await expect(expression).toHaveAttribute('style', /rotateX\(10deg\)/);
  await notify([176, 57, 0]);
  await notify(volume);
  await expect(expression).toHaveAttribute('data-resting', 'true');
  await notify([176, 11, 0]);
  await expect(expression).toHaveAttribute('style', /rotateX\(-10deg\)/);
  await expect(page.locator('.qme-live')).toContainText('VOL · Off');
  await notify([192, 1]);
  await expect(page.locator('.qme-live')).toContainText('01B');
  await expect(page.locator('.qme-live strong')).toHaveCount(0);
  await notify(volume);
  await expect(expression).toHaveAttribute('style', /rotateX\(0deg\)/);
  await notify(heel);
  await expect(expression).toHaveAttribute('style', /rotateX\(-10deg\)/);
  await notify([176, 11, 100]);
  await expect(expression).toHaveAttribute('style', /rotateX\(10deg\)/);
  expect(writes).toEqual([]);
});

test('3D pedal returns home after 15 seconds idle, excluding time held down', async ({ page }) => {
  await wireMidi(page, { [port]: async (bytes) => (bytes.length === 22 ? versionPages(3, 0) : savedSlot(collapse(bytes.subarray(13, -1))[6]!)) }, { plugged: [port], denials: 0 });
  await page.goto('/');
  const model = page.locator('.qme-scene');
  const body = page.locator('.qme-body');
  await expect(model).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.clock.install();
  await model.press('ArrowLeft');
  await page.clock.fastForward(12000);
  await model.press('ArrowRight');
  await model.press('ArrowUp');
  await page.clock.fastForward(12000);
  await expect(body).toHaveAttribute('style', /rotateX\(40deg\)/);
  await page.clock.fastForward(3100);
  await expect(body).toHaveAttribute('data-home', 'true');
  const rect = (await model.boundingBox())!;
  await page.mouse.move(rect.x + 60, rect.y + 60);
  await page.mouse.down();
  await page.mouse.move(rect.x + 100, rect.y + 30);
  await page.clock.fastForward(16000);
  await expect(body).toHaveAttribute('style', /rotateZ\(2\.8/);
  await page.mouse.up();
  await page.clock.runFor(100);
  await page.clock.fastForward(16000);
  await expect(body).toHaveAttribute('data-home', 'true');
  await expect(body).toHaveAttribute('style', /rotateX\(35deg\) rotateZ\(-10deg\)/);
});

test('global settings read back only edited fields and detect an external change', async ({ page }) => {
  const data = new Uint8Array(814);
  data.set([4, 16, 124, 0], 110);
  const view = new DataView(data.buffer);
  for (const id of [1, 8, 12, 16, 20, 28]) view.setFloat32(114 + id * 4, 100, true);
  for (const id of [9, 13, 17, 21]) view.setFloat32(114 + id * 4, 0.71, true);
  view.setFloat32(234, 50, true);
  const changes: number[][] = [];
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        const payload = collapse(bytes.subarray(13, -1));
        if (bytes[8] === 17) return bytes.length === 22 ? versionPages(3, 0, data) : savedSlot(payload[6]!);
        changes.push([...payload]);
        if (payload[0] === 8 && payload[4] === 1) data.set(payload.slice(6), 10);
        if (payload[0] === 5 && payload[4] === 30) data.set(payload.slice(8), 234);
        return [];
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  await expect(page.locator('.qme-list button').first()).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Global settings' }).click();
  const form = page.locator('.qme-global-form');
  const input = form.locator('#qme-global-inputLevel');
  await expect(input).toHaveValue('0');
  await input.fill('-2');
  await form.locator('#qme-global-level').fill('49');
  expect(changes).toEqual([]);
  await form.getByRole('button', { name: 'Apply (2)' }).click();
  await expect(form.getByRole('status')).toContainText('Confirmed by pedal');
  expect(changes).toEqual([
    [8, 16, 4, 0, 1, 0, 254, 255],
    [5, 16, 8, 0, 30, 0, 0, 0, 0, 0, 68, 66],
  ]);
  await input.fill('3');
  view.setInt16(10, 1, true);
  await form.getByRole('button', { name: 'Apply (1)' }).click();
  await expect(form.getByRole('alert')).toBeVisible();
  expect(changes).toHaveLength(2);
  await form.getByRole('button', { name: 'Refresh' }).click();
  await expect(input).toHaveValue('1');
  await form.getByRole('button', { name: 'Close' }).click();
  await expect(form).not.toBeVisible();
});

test('QME-100 shortcuts preview, confirm and send exactly one recall on the selected channel', async ({ page }) => {
  const sent: number[][] = [];
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        if (bytes[8] === 17) return bytes.length === 22 ? versionPages(3, 0) : savedSlot(collapse(bytes.subarray(13, -1))[6]!);
        sent.push([...bytes]);
        return [];
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  const rows = page.locator('.qme-list button');
  const dialog = page.locator('dialog[open]');
  await rows.nth(1).dblclick();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await rows.nth(1).dblclick();
  await expect(dialog).toContainText('01B Demo 2');
  await expect(dialog.locator('.qme-load')).toBeDisabled();
  await dialog.locator('select').selectOption('2');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(sent).toEqual([]);
  await rows.nth(1).press('Enter');
  await dialog.locator('.qme-load').click();
  await expect.poll(() => sent).toEqual([[177, 0, 0, 193, 1]]);
  await page.locator('.qme-shortcut input').check();
  await rows.first().click();
  await expect(page.locator('.qme-live')).toContainText('01B');
  await rows.first().dblclick();
  await expect
    .poll(() => sent)
    .toEqual([
      [177, 0, 0, 193, 1],
      [177, 0, 0, 193, 0],
    ]);
  await expect(page.locator('.qme-live')).toContainText('01A');
  await rows.first().dblclick();
  await expect(dialog).toContainText('01A Demo 1');
  expect(sent).toHaveLength(2);
});

test('QME-100 knobs edit a draft, preview live and verify a single preset upload', async ({ page }) => {
  const saved = savedSlot(0);
  const body = new Uint8Array(1208);
  const writes: number[][] = [];
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        const data = collapse(bytes.subarray(13, -1));
        if (bytes[8] === 17) return bytes.length === 22 ? versionPages(3, 0) : data[6] === 0 ? saved : savedSlot(data[6]!);
        writes.push([...data]);
        if (bytes.length === 30 && data[0] === 8) return [bytes];
        if (bytes[9] === 56 && bytes[10] === 9) {
          const offset = bytes[11]! + 128 * bytes[12]!;
          body.set(data, offset);
          if (offset + data.length === 1208) {
            expect([...body.slice(0, 16)]).toEqual([0, 0, 4, 0, 1, 0, 0, 0, 1, 0, 4, 0, 0, 0, 0, 0]);
            const view = new DataView(body.buffer);
            expect(view.getFloat32(8 + 132 + 144 + 4, true)).toBe(7);
            expect(view.getFloat32(8 + 132 + 144 + 8, true)).toBe(1);
            body.set(body.slice(0, 8), 8); // Stored reads replace the duplicate destination record.
            for (let i = 0; i < 7; i++) saved[i]!.set(expand(body.slice(8 + i * 185, 8 + (i + 1) * 185)), 13);
            return [Uint8Array.of(...bytes.slice(0, 9), 8, 0, 0, 0, ...expand([16, 32, 4, 0, 0, 0, 0, 0]), 247)];
          }
        }
        return [];
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  await expect(page.locator('.qme-list button').nth(1)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Resume reading')).toBeVisible();
  await page.locator('.qme-detail input').setInputFiles({
    name: 'algorithm.xml',
    mimeType: 'application/xml',
    buffer: Buffer.from(
      '<Root><Catalog Name="AMP"><Alg Code="2" Name="Demo"><Knob ID="1" Name="Gain" Dmin="0" Dmax="10" step="0.5"/><Switch ID="2" Name="Boost"><Menu ID="0" Name="Off"/><Menu ID="1" Name="On"/></Switch></Alg><Alg Code="3" Name="Second amp"><Knob ID="1" Name="Drive" default="7" Dmin="0" Dmax="10" step="1"/></Alg></Catalog></Root>',
    ),
  });
  const dial = page.getByRole('slider', { name: 'Gain' });
  const edit = page.locator('.qme-edit');
  await dial.press('ArrowUp');
  await expect(dial).toHaveAttribute('aria-valuenow', '7');
  await dial.dblclick();
  await expect(dial).toHaveAttribute('aria-valuenow', '6.5');
  await edit.locator('.knob-value').click();
  await edit.locator('.knob-input').fill('7');
  await edit.locator('.knob-input').press('Enter');
  expect(writes).toHaveLength(0);
  await page.locator('.qme-list button').nth(1).click();
  await page.locator('.qme-list button').first().click();
  await expect(dial).toHaveAttribute('aria-valuenow', '7');
  await edit.getByRole('button', { name: 'Listen live' }).click();
  await page.locator('dialog[open] .qme-save').click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]!.slice(8, 16)).toEqual([5, 0, 12, 0, 2, 1, 0, 0]);
  await edit.getByLabel('Boost').selectOption('1');
  await expect.poll(() => writes.length).toBe(3);
  await edit.getByRole('button', { name: /Save to pedal/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  expect(writes).toHaveLength(3);
  await edit.getByRole('button', { name: /Save to pedal/ }).click();
  const download = page.waitForEvent('download');
  await page.locator('dialog[open] .qme-save').click();
  expect((await download).suggestedFilename()).toContain('01A-Demo 1-backup');
  await expect(edit.getByRole('status')).toContainText('Saved and verified');
  await expect(dial).toHaveAttribute('aria-valuenow', '7');
  await expect(edit.getByRole('button', { name: /Save to pedal/ })).toBeDisabled();
  expect(writes).toHaveLength(10);
  await page.getByLabel('Block model · AMP').selectOption('3');
  expect(writes).toHaveLength(10);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Save model to pedal' }).click();
  await expect(page.locator('.qme-chain [aria-label^=AMP]')).toContainText('Second amp');
  await expect(page.getByRole('slider', { name: 'Drive' })).toHaveAttribute('aria-valuenow', '7');
  expect(writes).toHaveLength(17);
});

test('QME-100 can export or rename the active preset without a catalog, preserving the rest of the preset', async ({ page }) => {
  const saved = savedSlot(0);
  const initial = collapse(saved[0]!.subarray(13, -1));
  const payload = new Uint8Array(1208);
  let writes = 0;
  await wireMidi(
    page,
    {
      [port]: async (bytes) => {
        const data = collapse(bytes.subarray(13, -1));
        if (bytes[8] === 17) return bytes.length === 22 ? versionPages(3, 0) : data[6] === 0 ? saved : savedSlot(data[6]!);
        writes++;
        const offset = bytes[11]! + 128 * bytes[12]!;
        payload.set(data, offset);
        if (offset + data.length !== payload.length) return [];
        const first = payload.slice(8, 193);
        first.set(initial.subarray(0, 8));
        saved[0]!.set(expand(first), 13);
        return [Uint8Array.of(...bytes.slice(0, 9), 8, 0, 0, 0, ...expand([16, 32, 4, 0, 0, 0, 0, 0]), 247)];
      },
    },
    { plugged: [port], denials: 0 },
  );
  await page.goto('/');
  const rows = page.locator('.qme-list button');
  await expect(rows.nth(1)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Resume reading')).toBeVisible();
  const rename = page.getByRole('button', { name: 'Rename', exact: true });
  const dialog = page.getByRole('dialog');
  const input = dialog.getByRole('textbox');
  const submit = dialog.getByRole('button', { name: /Save to 01/ });
  await rows.nth(1).click();
  await rename.click();
  await input.fill('New copy');
  await expect(submit).toBeDisabled();
  const copy = page.waitForEvent('download');
  await dialog.getByRole('button', { name: /Export copy/ }).click();
  expect((await copy).suggestedFilename()).toBe('01B-New copy.prst');
  await page.keyboard.press('Escape');
  await expect(rows.nth(1)).toContainText('Demo 2');
  await rows.first().click();
  await rename.click();
  await input.fill('Not saved');
  await page.evaluate((name) => window.__midi.receive(name, [192, 1]), port);
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.qme-lcd b')).toHaveText('01B Demo 2');
  await page.evaluate((name) => window.__midi.receive(name, [192, 0]), port);
  await expect(page.locator('.qme-lcd b')).toHaveText('01A Demo 1');
  await expect(dialog).toHaveCount(0);
  await rename.click();
  await expect(input).toHaveValue('Demo 1');
  await expect(submit).toBeDisabled();
  for (const bad of ['  ', 'a'.repeat(16), 'Baixão']) {
    await input.fill(bad);
    await expect(submit).toBeDisabled();
  }
  await input.fill('TJB SLAP');
  await expect(submit).toBeEnabled();
  expect(writes).toBe(0);
  const backup = page.waitForEvent('download');
  await input.press('Enter');
  expect((await backup).suggestedFilename()).toBe('01A-Demo 1-backup.prst');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Name verified over USB')).toBeVisible();
  await expect(page.locator('.qme-lcd b')).toHaveText('01A TJB SLAP');
  await expect(page.locator('.qme-saved h2')).toContainText('TJB SLAP');
  await page.getByRole('searchbox').fill('tjb');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('TJB SLAP');
  const updated = page.waitForEvent('download');
  await page
    .locator('.qme-saved')
    .getByRole('button', { name: /Export preset/ })
    .click();
  expect((await updated).suggestedFilename()).toBe('01A-TJB SLAP.prst');
  expect(writes).toBe(7);
  const wanted = initial.slice(8);
  wanted.fill(0, 20, 36);
  wanted.set(new TextEncoder().encode('TJB SLAP'), 20);
  expect(payload.slice(16, 193)).toEqual(wanted);
});
