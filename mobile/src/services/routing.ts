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
  metersPerPixel = 2.4,
  startIndex = 0
): Array<[number, number]> {
  const rad = (-headingDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const metersPerLat = 111320;
  const metersPerLng = 111320 * Math.cos((riderPos.lat * Math.PI) / 180);
  const invScale = 1 / metersPerPixel;

  const projected: Array<[number, number]> = [];
  const start = startIndex > 0 ? startIndex : 0;
  for (let i = start; i < coords.length; i++) {
    const pt = coords[i];
    const dxM = (pt.lng - riderPos.lng) * metersPerLng;
    const dyM = (pt.lat - riderPos.lat) * metersPerLat;
    // Rotate so heading points up (-Y on screen)
    const rx = dxM * cos - dyM * sin;
    const ry = dxM * sin + dyM * cos;

    const sx = Math.round(100 + rx * invScale);
    const sy = Math.round(145 - ry * invScale);

    if (sx >= -20 && sx <= 220 && sy >= -20 && sy <= 220) {
      const cx = sx < 0 ? 0 : sx > 200 ? 200 : sx;
      const cy = sy < 0 ? 0 : sy > 200 ? 200 : sy;
      const prev = projected[projected.length - 1];
      if (!prev) {
        projected.push([cx, cy]);
      } else {
        const pdx = cx - prev[0];
        const pdy = cy - prev[1];
        if (pdx * pdx + pdy * pdy >= 36) {
          projected.push([cx, cy]);
        }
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

export interface GeocodedPlace {
  id: string;
  name: string;
  displayName: string;
  category?: string;
  location: LatLng;
  distanceM?: number;
}

const GEOCODE_CACHE = new Map<string, GeocodedPlace[]>();
const ROUTE_CACHE = new Map<string, CyclingRoute[]>();
const MAX_CACHE_ENTRIES = 32;

function cacheSet<T>(map: Map<string, T>, key: string, value: T) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

// Maps common cycling/location keywords to Nominatim bracketed OSM category queries
const POI_KEYWORDS: Record<string, { tag: string; label: string }> = {
  cafe: { tag: '[amenity=cafe]', label: 'CAFE' },
  café: { tag: '[amenity=cafe]', label: 'CAFE' },
  cafes: { tag: '[amenity=cafe]', label: 'CAFE' },
  coffee: { tag: '[amenity=cafe]', label: 'CAFE' },
  cafeteria: { tag: '[amenity=cafe]', label: 'CAFE' },
  park: { tag: '[leisure=park]', label: 'PARK' },
  parque: { tag: '[leisure=park]', label: 'PARK' },
  bike: { tag: '[shop=bicycle]', label: 'BIKE SHOP' },
  'bike shop': { tag: '[shop=bicycle]', label: 'BIKE SHOP' },
  bicicletaria: { tag: '[shop=bicycle]', label: 'BIKE SHOP' },
  bakery: { tag: '[shop=bakery]', label: 'BAKERY' },
  padaria: { tag: '[shop=bakery]', label: 'BAKERY' },
  water: { tag: '[shop=supermarket]', label: 'MARKET' },
  mercado: { tag: '[shop=supermarket]', label: 'MARKET' },
  supermarket: { tag: '[shop=supermarket]', label: 'MARKET' },
  supermercado: { tag: '[shop=supermarket]', label: 'MARKET' },
  restaurant: { tag: '[amenity=restaurant]', label: 'RESTAURANT' },
  restaurante: { tag: '[amenity=restaurant]', label: 'RESTAURANT' },
  pharmacy: { tag: '[amenity=pharmacy]', label: 'PHARMACY' },
  farmacia: { tag: '[amenity=pharmacy]', label: 'PHARMACY' },
  farmácia: { tag: '[amenity=pharmacy]', label: 'PHARMACY' },
  bar: { tag: '[amenity=bar]', label: 'BAR' },
  hospital: { tag: '[amenity=hospital]', label: 'HOSPITAL' },
};

export async function searchDestinations(
  query: string,
  near?: LatLng,
  limit = 6,
  signal?: AbortSignal
): Promise<GeocodedPlace[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const lower = trimmed.toLowerCase();
  const cacheKey = `${lower}|${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : 'none'}|${limit}`;
  const cached = GEOCODE_CACHE.get(cacheKey);
  if (cached) return cached;

  const poi = POI_KEYWORDS[lower];
  const params = new URLSearchParams({
    format: 'json',
    limit: String(Math.max(limit * 2, 12)),
  });

  if (poi && near) {
    const dLng = 0.06;
    const dLat = 0.05;
    params.set('q', poi.tag);
    params.set(
      'viewbox',
      `${(near.lng - dLng).toFixed(4)},${(near.lat + dLat).toFixed(4)},${(near.lng + dLng).toFixed(4)},${(near.lat - dLat).toFixed(4)}`
    );
    params.set('bounded', '1');
  } else {
    params.set('q', trimmed);
    if (near) {
      const dLng = 0.25;
      const dLat = 0.2;
      params.set(
        'viewbox',
        `${(near.lng - dLng).toFixed(4)},${(near.lat + dLat).toFixed(4)},${(near.lng + dLng).toFixed(4)},${(near.lat - dLat).toFixed(4)}`
      );
      params.set('bounded', '0');
    }
  }

  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { 'User-Agent': 'GhostMapMobile/1.0' },
    signal,
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{
    place_id: number | string;
    display_name: string;
    name?: string;
    type?: string;
    lat: string;
    lon: string;
  }>;

  const places: GeocodedPlace[] = [];
  for (const item of data) {
    const name = item.name?.trim() || item.display_name.split(',')[0].trim();
    if (poi && !item.name?.trim()) continue; // skip unnamed polygons/nodes for category searches
    const location = { lat: Number(item.lat), lng: Number(item.lon) };
    places.push({
      id: String(item.place_id),
      name,
      displayName: item.display_name,
      category: poi?.label ?? item.type?.replace(/_/g, ' ').toUpperCase(),
      location,
      distanceM: near ? Math.round(haversineM(near, location)) : undefined,
    });
  }

  if (near) {
    places.sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity));
  }

  const sliced = places.slice(0, limit);
  cacheSet(GEOCODE_CACHE, cacheKey, sliced);
  return sliced;
}

export async function geocodeDestination(
  query: string,
  near?: LatLng
): Promise<{ name: string; location: LatLng } | null> {
  const results = await searchDestinations(query, near, 1);
  if (!results.length) return null;
  return {
    name: results[0].name,
    location: results[0].location,
  };
}

export function decodePolyline(encoded: string, precision = 1e5): LatLng[] {
  const coords: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    coords.push({ lat: lat / precision, lng: lng / precision });
  }

  return coords;
}

export async function fetchCyclingRoutes(
  origin: LatLng,
  destination: LatLng,
  label = 'Custom Cycling Route'
): Promise<CyclingRoute[]> {
  const cacheKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}->${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}|${label}`;
  const cached = ROUTE_CACHE.get(cacheKey);
  if (cached) return cached;

  const url = `https://router.project-osrm.org/route/v1/cycling/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=polyline6&steps=true&alternatives=true`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    routes?: Array<{
      distance: number;
      duration: number;
      geometry: string;
      legs: Array<{
        steps: Array<{
          name: string;
          distance: number;
          maneuver: { type: string; modifier?: string; location: [number, number] };
        }>;
      }>;
    }>;
  };
  if (!data.routes?.length) return [];

  const now = Date.now();
  const routes = data.routes.map((r, idx) => {
    const coords = decodePolyline(r.geometry, 1e6);
    const steps: RouteStep[] = (r.legs[0]?.steps ?? []).map((s) => ({
      instruction:
        s.maneuver.type === 'arrive'
          ? 'Arrive at destination'
          : `${s.maneuver.modifier ?? 'Continue'} onto ${s.name || 'bike path'}`,
      street: s.name || 'Bike Path',
      maneuver: mapOsrmManeuver(s.maneuver.type, s.maneuver.modifier),
      distanceM: Math.round(s.distance),
      location: { lat: s.maneuver.location[1], lng: s.maneuver.location[0] },
    }));

    return {
      id: `osrm-${now}-${idx}`,
      name: idx === 0 ? label : `${label} (ALT ${idx})`,
      source: 'osrm' as const,
      distanceM: Math.round(r.distance),
      durationS: Math.round(r.duration),
      coords,
      steps,
    };
  });

  cacheSet(ROUTE_CACHE, cacheKey, routes);
  return routes;
}

export async function fetchCyclingRoute(
  origin: LatLng,
  destination: LatLng,
  label = 'Custom Cycling Route'
): Promise<CyclingRoute | null> {
  const routes = await fetchCyclingRoutes(origin, destination, label);
  return routes[0] ?? null;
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
