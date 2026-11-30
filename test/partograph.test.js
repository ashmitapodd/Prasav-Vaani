import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyReading, validate, schedule, HOUR, MIN } from '../public/js/partograph.js';

const patient = (t0) => ({ bed: 3, name: 'Sunita', admittedAt: t0, readings: [], activeStart: null, status: 'labour' });

test('alert line crossed when progress is slower than 1 cm per hour', () => {
  const t0 = Date.now() - 5 * HOUR;
  const p = patient(t0);
  assert.deepEqual(applyReading(p, { t: t0, dilatation: 4 }), []);
  const alerts = applyReading(p, { t: t0 + 4 * HOUR, dilatation: 6 });
  assert.equal(alerts[0].type, 'ALERT_LINE');
  assert.equal(alerts[0].escalateNow, true);
});

test('action line crossed 4 hours to the right of the alert line', () => {
  const t0 = Date.now() - 9 * HOUR;
  const p = patient(t0);
  applyReading(p, { t: t0, dilatation: 4 });
  const alerts = applyReading(p, { t: t0 + 8 * HOUR, dilatation: 5 });
  assert.equal(alerts[0].type, 'ACTION_LINE');
});

test('normal progress raises nothing', () => {
  const t0 = Date.now() - 5 * HOUR;
  const p = patient(t0);
  applyReading(p, { t: t0, dilatation: 4 });
  assert.deepEqual(applyReading(p, { t: t0 + 4 * HOUR, dilatation: 8, fhr: 140 }), []);
});

test('fetal heart rate, BP and fever alerts', () => {
  const p = patient(Date.now());
  const types = applyReading(p, { t: Date.now(), fhr: 100, bpSys: 150, bpDia: 100, tempC: 38.4 }).map((a) => a.type);
  assert.deepEqual(types, ['FHR_LOW', 'BP_HIGH', 'TEMP_HIGH']);
});

test('impossible and dropped values are caught before saving', () => {
  const p = patient(Date.now() - HOUR);
  applyReading(p, { t: Date.now() - HOUR, dilatation: 8 });
  const issues = validate(p, { dilatation: 4, fhr: 400 });
  assert.ok(issues.some((i) => i.kind === 'impossible' && i.field === 'fhr'));
  assert.ok(issues.some((i) => i.kind === 'dropped' && i.prev === 8));
});

test('checks fall due on schedule', () => {
  const now = Date.now();
  const p = patient(now - 40 * MIN);
  applyReading(p, { t: now - 35 * MIN, fhr: 140, contractions: 3, pulse: 88 });
  const s = schedule(p, now);
  assert.ok(s.due.some((d) => d.field === 'fhr'));
});
