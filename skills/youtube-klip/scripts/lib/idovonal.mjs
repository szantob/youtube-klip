// A klip idővonala: hol kezdődik az egyes szakasz a kimenetben, és mennyi a teljes hossz.

export const ATTUNES = 0.3; // szakaszok közötti kép- és hangáttűnés (mp)
export const KEP_ATTUNES = 0.5; // állókép és videó közötti áttűnés (mp)

export function idovonal(klip) {
  const atfedes = klip.atmenet === 'attunes' ? ATTUNES : 0;
  const b = klip.borito, z = klip.zaro;
  const elotag = b && (b.mod === 'allokep' || b.mod === 'mindketto') ? b.hossz : 0;
  const utotag = z && z.mod === 'allokep' ? z.hossz : 0;
  let veg = 0;
  const szakaszok = klip.szakaszok.map((s, i) => {
    const hossz = s.ig - s.tol;
    const kezd = i === 0 ? 0 : veg - atfedes;
    veg = kezd + hossz;
    return { tol: s.tol, ig: s.ig, hossz, kezd };
  });
  return { elotag, utotag, szakaszok, torzs: veg, teljes: elotag + veg + utotag };
}
