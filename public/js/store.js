// Ward state, kept in the browser (localStorage) so the prototype works offline and needs no database.
import { applyReading, HOUR, MIN } from './partograph.js';

const KEY = 'prasav-vaani-ward-v1';

export function loadWard() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.patients)) return s;
  } catch { /* fall through to demo ward */ }
  return seedWard(Date.now());
}

export function saveWard(ward) {
  localStorage.setItem(KEY, JSON.stringify(ward));
}

export function resetWard() {
  localStorage.removeItem(KEY);
  return seedWard(Date.now());
}

function newPatient(bed, name, primi, admittedAt, nameHi = name) {
  return { bed, name, nameHi, primi, admittedAt, readings: [], activeStart: null, status: 'labour', openAlerts: [], log: [] };
}

// Three women at different stages. Bed 3 is about to cross the alert line, so the
// alert can be shown live in a demo by saying a 6 cm reading for her.
export function seedWard(now) {
  const ward = { patients: [], audit: [], mo: { name: 'Dr. Meena Sharma', phone: '+91 98XXX 41207' } };

  const rekha = newPatient(1, 'Rekha', false, now - 2.5 * HOUR, 'रेखा');
  feed(rekha, [
    { t: now - 2.5 * HOUR, dilatation: 5, fhr: 138, contractions: 3, contractionSec: 30, pulse: 86, bpSys: 118, bpDia: 76, tempC: 36.9, liquor: 'C' },
    { t: now - 2 * HOUR, fhr: 142, contractions: 3, contractionSec: 35, pulse: 88 },
    { t: now - 1.5 * HOUR, fhr: 136, contractions: 4, contractionSec: 35, pulse: 90 },
    { t: now - 1 * HOUR, fhr: 140, contractions: 4, contractionSec: 40, pulse: 88, tempC: 37.0 },
    { t: now - 29 * MIN, fhr: 144, contractions: 4, contractionSec: 40, pulse: 92 },
  ]);

  const pooja = newPatient(2, 'Pooja', true, now - 1.2 * HOUR, 'पूजा');
  feed(pooja, [
    { t: now - 1.2 * HOUR, dilatation: 3, fhr: 150, contractions: 2, contractionSec: 25, pulse: 84, bpSys: 112, bpDia: 72, tempC: 36.8, liquor: 'C' },
    { t: now - 40 * MIN, fhr: 148, contractions: 2, contractionSec: 30, pulse: 86 },
    { t: now - 12 * MIN, fhr: 146, contractions: 3, contractionSec: 30, pulse: 84 },
  ]);

  const sunita = newPatient(3, 'Sunita', true, now - 4.3 * HOUR, 'सुनीता');
  feed(sunita, [
    { t: now - 4.3 * HOUR, dilatation: 4, fhr: 140, contractions: 3, contractionSec: 30, pulse: 88, bpSys: 124, bpDia: 80, tempC: 37.1, liquor: 'C' },
    { t: now - 3.8 * HOUR, fhr: 138, contractions: 3, contractionSec: 35, pulse: 90 },
    { t: now - 3.3 * HOUR, fhr: 142, contractions: 3, contractionSec: 35, pulse: 88 },
    { t: now - 2.8 * HOUR, fhr: 136, contractions: 3, contractionSec: 35, pulse: 92, tempC: 37.2 },
    { t: now - 2.3 * HOUR, fhr: 134, contractions: 3, contractionSec: 40, pulse: 92 },
    { t: now - 1.8 * HOUR, fhr: 138, contractions: 3, contractionSec: 40, pulse: 94 },
    { t: now - 1.3 * HOUR, fhr: 132, contractions: 3, contractionSec: 40, pulse: 94 },
    { t: now - 0.8 * HOUR, fhr: 136, contractions: 3, contractionSec: 40, pulse: 96, tempC: 37.3 },
    { t: now - 22 * MIN, fhr: 134, contractions: 3, contractionSec: 40, pulse: 96 },
  ]);

  ward.patients.push(rekha, pooja, sunita);
  return ward;
}

function feed(p, readings) {
  for (const r of readings) applyReading(p, { ...r, confirmed: true, source: 'seed' });
}

export function admit(ward, bed, name, primi, now) {
  ward.patients = ward.patients.filter((x) => !(x.bed === bed && x.status === 'labour'));
  const p = newPatient(bed, name, primi, now);
  ward.patients.push(p);
  return p;
}

export function activePatient(ward, bed) {
  return ward.patients.find((p) => p.bed === bed && p.status === 'labour') ?? null;
}

export function audit(ward, entry) {
  ward.audit.unshift({ at: Date.now(), ...entry });
  ward.audit = ward.audit.slice(0, 200);
}
