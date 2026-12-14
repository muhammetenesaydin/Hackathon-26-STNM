// Eski Flutter projesindeki navigation_service.dart'tan TypeScript'e taşındı.

export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000, toR = Math.PI / 180;
  const dp = (lat2 - lat1) * toR, dl = (lng2 - lng1) * toR;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function bearing(lat1: number, lng1: number, lat2: number, lng2: number) {
  const toR = Math.PI / 180;
  const y = Math.sin((lng2 - lng1) * toR) * Math.cos(lat2 * toR);
  const x = Math.cos(lat1 * toR) * Math.sin(lat2 * toR) - Math.sin(lat1 * toR) * Math.cos(lat2 * toR) * Math.cos((lng2 - lng1) * toR);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Kullanıcının baktığı yöne göre hedefin saat kadranı yönü (1-12). */
export function clockDirection(heading: number, targetBearing: number) {
  const rel = (targetBearing - heading + 360) % 360;
  const c = Math.floor(((rel + 15) % 360) / 30);
  return c === 0 ? 12 : c;
}

export function spokenDistance(m: number) {
  if (m < 1000) return `${Math.max(5, Math.round(m / 5) * 5)} metre`;
  return `${(m / 1000).toFixed(1).replace(".", ",")} kilometre`;
}

/** Güzergâh çizgisi üzerinde başlangıçtan `dist` metre ötedeki nokta (otobüs simülasyonu için). */
export function pointAlong(shape: [number, number][], dist: number): [number, number] {
  let acc = 0;
  for (let i = 1; i < shape.length; i++) {
    const [a, b] = [shape[i - 1], shape[i]];
    const seg = distanceM(a[0], a[1], b[0], b[1]);
    if (acc + seg >= dist) {
      const t = seg ? (dist - acc) / seg : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    acc += seg;
  }
  return shape[shape.length - 1];
}
