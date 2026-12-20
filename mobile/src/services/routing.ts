import type { ManeuverCode } from './bleProtocol';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RouteStep {
  instruction: string;
  street: string;
  maneuver: ManeuverCode;
  distanceM: number;
  location: LatLng;
}

export interface CyclingRoute {
  id: string;
  name: string;
  source: 'osrm' | 'strava';
  distanceM: number;
  durationS: number;
  elevationGainM?: number;
  coords: LatLng[];
  steps: RouteStep[];
}

export interface RecordedTrackPoint {
  lat: number;
  lng: number;
  ele?: number;
  time: string;
}

export function haversineM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export function bearingDeg(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLon = toRad(b.lng - a.lng);
  const y = Math.sin(dLon) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function unwrapAngle(prev: number, next: number): number {
  let delta = ((next - prev + 540) % 360) - 180;
  if (delta < -180) delta += 360;
  return prev + delta;
}

/**
 * Project GPS polyline into 200x200 Ghost Map screen space (heading-up, rider at [100, 145]).
 */
export function projectPolylineToScreen(
  coords: LatLng[],
  riderPos: LatLng,
  headingDeg: number,
  metersPerPixel = 2.4
): Array<[number, number]> {
  const rad = (-headingDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const metersPerLat = 111320;
  const metersPerLng = 111320 * Math.cos((riderPos.lat * Math.PI) / 180);

  const projected: Array<[number, number]> = [];
  for (const pt of coords) {
    const dxM = (pt.lng - riderPos.lng) * metersPerLng;
    const dyM = (pt.lat - riderPos.lat) * metersPerLat;
    // Rotate so heading points up (-Y on screen)
    const rx = dxM * cos - dyM * sin;
    const ry = dxM * sin + dyM * cos;

    const sx = Math.round(100 + rx / metersPerPixel);
    const sy = Math.round(145 - ry / metersPerPixel);

    if (sx >= -20 && sx <= 220 && sy >= -20 && sy <= 220) {
      const clamped: [number, number] = [
        Math.max(0, Math.min(200, sx)),
        Math.max(0, Math.min(200, sy)),
      ];
      const prev = projected[projected.length - 1];
      if (!prev || Math.hypot(clamped[0] - prev[0], clamped[1] - prev[1]) >= 6) {
        projected.push(clamped);
      }
    }
    if (projected.length >= 24) break;
  }

  return projected;
}

export function mapOsrmManeuver(type?: string, modifier?: string): ManeuverCode {
  if (type === 'arrive') return 'F';
  if (!modifier) return 'S';
  if (modifier === 'slight right') return 'SR';
  if (modifier === 'slight left') return 'SL';
  if (modifier.includes('right')) return 'R';
  if (modifier.includes('left')) return 'L';
  if (modifier === 'uturn') return 'U';
  return 'S';
}

export async function geocodeDestination(query: string): Promise<{ name: string; location: LatLng } | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'GhostMapMobile/1.0' },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  if (!data.length) return null;
  return {
    name: data[0].display_name.split(',')[0],
    location: { lat: Number(data[0].lat), lng: Number(data[0].lon) },
  };
}

export async function fetchCyclingRoute(
  origin: LatLng,
  destination: LatLng,
  label = 'Custom Cycling Route'
): Promise<CyclingRoute | null> {
  const url = `https://router.project-osrm.org/route/v1/cycling/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson&steps=true`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    routes?: Array<{
      distance: number;
      duration: number;
      geometry: { coordinates: Array<[number, number]> };
      legs: Array<{
        steps: Array<{
          name: string;
          distance: number;
          maneuver: { type: string; modifier?: string; location: [number, number] };
        }>;
      }>;
    }>;
  };
  if (!data.routes?.length) return null;
  const r = data.routes[0];
  const coords: LatLng[] = r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
  const steps: RouteStep[] = (r.legs[0]?.steps ?? []).map((s) => ({
    instruction: s.maneuver.type === 'arrive' ? 'Arrive at destination' : `${s.maneuver.modifier ?? 'Continue'} onto ${s.name || 'bike path'}`,
    street: s.name || 'Bike Path',
    maneuver: mapOsrmManeuver(s.maneuver.type, s.maneuver.modifier),
    distanceM: Math.round(s.distance),
    location: { lat: s.maneuver.location[1], lng: s.maneuver.location[0] },
  }));

  return {
    id: `osrm-${Date.now()}`,
    name: label,
    source: 'osrm',
    distanceM: Math.round(r.distance),
    durationS: Math.round(r.duration),
    coords,
    steps,
  };
}

/**
 * Build turn-by-turn steps heuristically from a Strava route polyline.
 */
export function buildStepsFromPolyline(coords: LatLng[], routeName: string): RouteStep[] {
  if (coords.length < 2) return [];
  const steps: RouteStep[] = [];
  let prevBearing = bearingDeg(coords[0], coords[1]);

  for (let i = 1; i + 1 < coords.length; i++) {
    const nextBearing = bearingDeg(coords[i], coords[i + 1]);
    const diff = ((nextBearing - prevBearing + 540) % 360) - 180;
    if (Math.abs(diff) >= 32) {
      const maneuver: ManeuverCode =
        diff > 140 || diff < -140
          ? 'U'
          : diff > 55
            ? 'R'
            : diff > 0
              ? 'SR'
              : diff < -55
                ? 'L'
                : 'SL';
      steps.push({
        instruction: `Turn ${maneuver} along ${routeName}`,
        street: routeName,
        maneuver,
        distanceM: Math.round(haversineM(coords[i - 1], coords[i])),
        location: coords[i],
      });
    }
    prevBearing = nextBearing;
  }

  steps.push({
    instruction: `Finish ${routeName}`,
    street: routeName,
    maneuver: 'F',
    distanceM: 0,
    location: coords[coords.length - 1],
  });

  return steps;
}

/**
 * Generate a Strava-compatible GPX XML string for uploading recorded rides.
 */
export function generateGpxXml(name: string, points: RecordedTrackPoint[]): string {
  const escapedName = name.replace(/[<>&'"]/g, '');
  const trkpts = points
    .map(
      (pt) =>
        `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}">${
          pt.ele !== undefined ? `<ele>${pt.ele.toFixed(1)}</ele>` : ''
        }<time>${pt.time}</time></trkpt>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Ghost Map Mobile" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escapedName}</name>
    <type>cycling</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}
