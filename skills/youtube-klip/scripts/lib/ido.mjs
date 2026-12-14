// Időpontok: "1:58:56.2", "58:56.2", "56.2" vagy szám → másodperc; és vissza.

export function parseIdo(x) {
  if (typeof x === 'number') return Number.isFinite(x) && x >= 0 ? x : NaN;
  if (typeof x !== 'string') return NaN;
  const s = x.trim();
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) return NaN;
  const p = s.split(':').map(Number);
  if (p.slice(1).some((v) => v >= 60)) return NaN;
  return p.reduce((acc, v) => acc * 60 + v, 0);
}

export function formatIdo(sec) {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = (ms % 60000) / 1000;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

export function assIdo(sec) {
  const cs = Math.round(sec * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor(cs / 6000) % 60;
  const s = (cs % 6000) / 100;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

export function rovidIdo(sec) {
  const t = Math.floor(sec);
  const h = Math.floor(t / 3600);
  const mm = String(Math.floor(t / 60) % 60);
  const ss = String(t % 60).padStart(2, '0');
  return h ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}
