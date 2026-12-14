// A vtt-atirat.mjs .szavak.txt kimenetének beolvasása: "hh:mm:ss.fff  szó" soronként.

import { parseIdo } from './ido.mjs';

export function szavakBeolvas(szoveg) {
  return szoveg.split(/\r?\n/).flatMap((sor) => {
    const m = sor.match(/^(\d{2}:\d{2}:\d{2}\.\d{3}) {2}(.+)$/);
    return m ? [{ t: parseIdo(m[1]), w: m[2] }] : [];
  });
}
