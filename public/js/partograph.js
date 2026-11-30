// WHO modified partograph rules. All alerting is done here, in plain code, never by a model.
// Alert line: starts at the first active-phase reading (>= 4 cm) and rises 1 cm per hour.
// Action line: parallel to the alert line, 4 hours to its right.

export const HOUR = 3600 * 1000;
export const MIN = 60 * 1000;

export const INTERVALS = {
  fhr: 30 * MIN,
  contractions: 30 * MIN,
  pulse: 30 * MIN,
  tempC: 2 * HOUR,
  bpSys: 4 * HOUR,
  dilatation: 4 * HOUR,
};

export const LIMITS = {
  dilatation: [0, 10],
  fhr: [60, 220],
  contractions: [0, 7],
  contractionSec: [5, 120],
  pulse: [30, 200],
  bpSys: [60, 260],
  bpDia: [30, 160],
  tempC: [34, 42.5],
};

export function alertLineAt(p, t) {
  if (!p.activeStart) return null;
  return Math.min(10, p.activeStart.d + (t - p.activeStart.t) / HOUR);
}

export function actionLineAt(p, t) {
  if (!p.activeStart) return null;
  return Math.min(10, p.activeStart.d + (t - p.activeStart.t) / HOUR - 4);
}

export function lastValue(p, field) {
  for (let i = p.readings.length - 1; i >= 0; i--) {
    const r = p.readings[i];
    if (r[field] != null) return { v: r[field], t: r.t };
  }
  return null;
}

// Returns problems that must be resolved by asking the nurse again, before anything is saved.
export function validate(p, fields) {
  const issues = [];
  for (const [k, v] of Object.entries(fields)) {
    const lim = LIMITS[k];
    if (lim && (v < lim[0] || v > lim[1])) issues.push({ field: k, value: v, kind: 'impossible' });
  }
  const lastDil = lastValue(p, 'dilatation');
  if (fields.dilatation != null && lastDil && fields.dilatation < lastDil.v) {
    issues.push({ field: 'dilatation', value: fields.dilatation, prev: lastDil.v, kind: 'dropped' });
  }
  if (fields.bpSys != null && fields.bpDia != null && fields.bpDia >= fields.bpSys) {
    issues.push({ field: 'bpDia', value: fields.bpDia, kind: 'impossible' });
  }
  return issues;
}

// Applies a confirmed reading and returns the alerts it triggers.
export function applyReading(p, reading) {
  p.readings.push(reading);
  const alerts = [];
  const t = reading.t;
  if (reading.dilatation != null) {
    if (!p.activeStart && reading.dilatation >= 4) {
      p.activeStart = { t, d: reading.dilatation };
    } else if (p.activeStart) {
      const action = actionLineAt(p, t);
      const alert = alertLineAt(p, t);
      if (reading.dilatation < action - 0.05) alerts.push(mk(p, 'ACTION_LINE', 'red', true, reading));
      else if (reading.dilatation < alert - 0.05) alerts.push(mk(p, 'ALERT_LINE', 'red', true, reading));
    }
    if (reading.dilatation >= 10) alerts.push(mk(p, 'FULL_DILATATION', 'amber', false, reading));
  }
  if (reading.fhr != null && reading.fhr < 110) alerts.push(mk(p, 'FHR_LOW', 'red', false, reading));
  if (reading.fhr != null && reading.fhr > 160) alerts.push(mk(p, 'FHR_HIGH', 'red', false, reading));
  if ((reading.bpSys ?? 0) >= 140 || (reading.bpDia ?? 0) >= 90) alerts.push(mk(p, 'BP_HIGH', 'red', false, reading));
  if (reading.tempC != null && reading.tempC >= 38) alerts.push(mk(p, 'TEMP_HIGH', 'red', false, reading));
  if (reading.liquor === 'M') alerts.push(mk(p, 'MECONIUM', 'amber', false, reading));
  if (reading.pulse != null && reading.pulse > 120) alerts.push(mk(p, 'PULSE_HIGH', 'amber', false, reading));
  return alerts;
}

function mk(p, type, severity, escalateNow, reading) {
  return {
    id: `${p.bed}-${type}-${reading.t}`,
    bed: p.bed, name: p.name, type, severity, escalateNow,
    reading: { ...reading }, raisedAt: reading.t, lastSpokenAt: 0, ack: false, escalated: false,
  };
}

// Which checks are due, and when the next one falls due.
export function schedule(p, now) {
  const due = [];
  let next = Infinity;
  for (const [field, every] of Object.entries(INTERVALS)) {
    if (field === 'dilatation' && !p.readings.some((r) => r.dilatation != null)) continue;
    const last = lastValue(p, field);
    const from = last ? last.t : p.admittedAt;
    const at = from + every;
    if (at <= now) due.push({ field, overdueMin: Math.round((now - at) / MIN) });
    next = Math.min(next, at);
  }
  return { due, nextAt: next };
}

export function status(p, now) {
  if (p.status !== 'labour') return p.status;
  const openRed = (p.openAlerts ?? []).some((a) => a.severity === 'red');
  if (openRed) return 'red';
  const { due } = schedule(p, now);
  if (due.length || (p.openAlerts ?? []).length) return 'amber';
  return 'green';
}

export function hoursInLabour(p, now) {
  return Math.max(0, (now - p.admittedAt) / HOUR);
}
