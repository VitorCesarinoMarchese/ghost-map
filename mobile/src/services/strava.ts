import { buildStepsFromPolyline, generateGpxXml, type CyclingRoute, type LatLng, type RecordedTrackPoint } from './routing';

export const STRAVA_CONFIG = {
  AUTH_ENDPOINT: 'https://www.strava.com/oauth/mobile/authorize',
  TOKEN_ENDPOINT: 'https://www.strava.com/oauth/token',
  API_BASE: 'https://www.strava.com/api/v3',
  SCOPES: 'read,activity:read_all,activity:write,profile:read_all',
} as const;

export interface StravaTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix seconds
}

export interface StravaAthlete {
  id: number;
  firstname: string;
  lastname: string;
  city?: string;
  country?: string;
  bikesCount?: number;
  ytdRideKm?: number;
}

export interface StravaRouteItem {
  id: string;
  name: string;
  distanceM: number;
  elevationGainM: number;
  estimatedTimeS: number;
  summaryPolyline: string;
  starred: boolean;
}

export interface StravaActivityItem {
  id: string;
  name: string;
  sportType: string;
  distanceM: number;
  movingTimeS: number;
  elevationGainM: number;
  averageSpeedMs: number;
  startDate: string;
  summaryPolyline: string;
}

/**
 * Decode Google/Strava Encoded Polyline Algorithm format into LatLng[].
 */
export function decodePolyline(encoded: string): LatLng[] {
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

    coords.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return coords;
}

/**
 * Encode LatLng[] into Google/Strava Encoded Polyline format.
 */
export function encodePolyline(coords: LatLng[]): string {
  const encodeSigned = (num: number): string => {
    let sgn = num << 1;
    if (num < 0) sgn = ~sgn;
    let out = '';
    while (sgn >= 0x20) {
      out += String.fromCharCode((0x20 | (sgn & 0x1f)) + 63);
      sgn >>= 5;
    }
    out += String.fromCharCode(sgn + 63);
    return out;
  };

  let lastLat = 0;
  let lastLng = 0;
  let result = '';
  for (const pt of coords) {
    const lat = Math.round(pt.lat * 1e5);
    const lng = Math.round(pt.lng * 1e5);
    result += encodeSigned(lat - lastLat);
    result += encodeSigned(lng - lastLng);
    lastLat = lat;
    lastLng = lng;
  }
  return result;
}

export function stravaRouteToCyclingRoute(item: StravaRouteItem): CyclingRoute {
  const coords = decodePolyline(item.summaryPolyline);
  return {
    id: `strava-${item.id}`,
    name: item.name,
    source: 'strava',
    distanceM: item.distanceM,
    durationS: item.estimatedTimeS,
    elevationGainM: item.elevationGainM,
    coords,
    steps: buildStepsFromPolyline(coords, item.name),
  };
}

export async function exchangeStravaCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
}): Promise<{ tokens: StravaTokens; athlete: StravaAthlete }> {
  const res = await fetch(STRAVA_CONFIG.TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      code: params.code,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) {
    throw new Error(`Strava OAuth exchange failed (${res.status})`);
  }
  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    athlete: { id: number; firstname: string; lastname: string; city?: string; country?: string };
  };
  return {
    tokens: {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: data.expires_at,
    },
    athlete: {
      id: data.athlete.id,
      firstname: data.athlete.firstname,
      lastname: data.athlete.lastname,
      city: data.athlete.city,
      country: data.athlete.country,
    },
  };
}

export async function fetchStravaRoutes(accessToken: string, athleteId: number): Promise<StravaRouteItem[]> {
  const res = await fetch(`${STRAVA_CONFIG.API_BASE}/athletes/${athleteId}/routes?per_page=20`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Strava routes failed (${res.status})`);
  const rows = (await res.json()) as Array<{
    id_str: string;
    name: string;
    distance: number;
    elevation_gain: number;
    estimated_moving_time: number;
    starred: boolean;
    map?: { summary_polyline?: string };
  }>;
  return rows
    .filter((r) => Boolean(r.map?.summary_polyline))
    .map((r) => ({
      id: r.id_str,
      name: r.name,
      distanceM: Math.round(r.distance),
      elevationGainM: Math.round(r.elevation_gain),
      estimatedTimeS: Math.round(r.estimated_moving_time),
      summaryPolyline: r.map?.summary_polyline ?? '',
      starred: Boolean(r.starred),
    }));
}

export async function fetchStravaActivities(accessToken: string): Promise<StravaActivityItem[]> {
  const res = await fetch(`${STRAVA_CONFIG.API_BASE}/athlete/activities?per_page=15`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Strava activities failed (${res.status})`);
  const rows = (await res.json()) as Array<{
    id: number;
    name: string;
    sport_type: string;
    distance: number;
    moving_time: number;
    total_elevation_gain: number;
    average_speed: number;
    start_date_local: string;
    map?: { summary_polyline?: string };
  }>;
  return rows.map((a) => ({
    id: String(a.id),
    name: a.name,
    sportType: a.sport_type,
    distanceM: Math.round(a.distance),
    movingTimeS: Math.round(a.moving_time),
    elevationGainM: Math.round(a.total_elevation_gain),
    averageSpeedMs: a.average_speed,
    startDate: a.start_date_local,
    summaryPolyline: a.map?.summary_polyline ?? '',
  }));
}

export async function uploadRideToStrava(params: {
  accessToken: string;
  name: string;
  description: string;
  points: RecordedTrackPoint[];
}): Promise<{ uploadId: number; status: string }> {
  const gpx = generateGpxXml(params.name, params.points);
  const form = new FormData();
  form.append('data_type', 'gpx');
  form.append('name', params.name);
  form.append('description', params.description);
  form.append('sport_type', 'Ride');
  form.append(
    'file',
    new Blob([gpx], { type: 'application/gpx+xml' }),
    'ghost-map-ride.gpx'
  );

  const res = await fetch(`${STRAVA_CONFIG.API_BASE}/uploads`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${params.accessToken}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Strava upload failed (${res.status})`);
  const data = (await res.json()) as { id: number; status: string };
  return { uploadId: data.id, status: data.status };
}

/**
 * Rich Demo / Offline Strava Dataset so the app works immediately before OAuth keys are entered.
 */
const DEMO_IBIRAPUERA_COORDS: LatLng[] = [
  { lat: -23.5874, lng: -46.6576 },
  { lat: -23.5842, lng: -46.6608 },
  { lat: -23.5791, lng: -46.6634 },
  { lat: -23.5745, lng: -46.6672 },
  { lat: -23.5698, lng: -46.6718 },
  { lat: -23.5642, lng: -46.6765 },
  { lat: -23.5588, lng: -46.6821 },
  { lat: -23.5529, lng: -46.6894 },
  { lat: -23.5471, lng: -46.6978 },
  { lat: -23.5463, lng: -46.7219 },
];

const DEMO_MARGINAL_COORDS: LatLng[] = [
  { lat: -23.5992, lng: -46.6912 },
  { lat: -23.5915, lng: -46.6934 },
  { lat: -23.5824, lng: -46.6951 },
  { lat: -23.5731, lng: -46.6968 },
  { lat: -23.5640, lng: -46.7012 },
  { lat: -23.5558, lng: -46.7096 },
  { lat: -23.5481, lng: -46.7185 },
];

const DEMO_PAULISTA_COORDS: LatLng[] = [
  { lat: -23.5707, lng: -46.6456 },
  { lat: -23.5665, lng: -46.6498 },
  { lat: -23.5614, lng: -46.6559 },
  { lat: -23.5568, lng: -46.6612 },
  { lat: -23.5521, lng: -46.6645 },
  { lat: -23.5485, lng: -46.6601 },
];

export const DEMO_STRAVA_ATHLETE: StravaAthlete = {
  id: 911046,
  firstname: 'GHOST',
  lastname: 'RIDER',
  city: 'São Paulo',
  country: 'BR',
  bikesCount: 2,
  ytdRideKm: 1428,
};

export const DEMO_STRAVA_ROUTES: StravaRouteItem[] = [
  {
    id: '9001',
    name: 'IBIRAPUERA → VILLA-LOBOS',
    distanceM: 11840,
    elevationGainM: 142,
    estimatedTimeS: 2140,
    summaryPolyline: encodePolyline(DEMO_IBIRAPUERA_COORDS),
    starred: true,
  },
  {
    id: '9002',
    name: 'CICLOVIA MARGINAL PINHEIROS',
    distanceM: 14200,
    elevationGainM: 64,
    estimatedTimeS: 2380,
    summaryPolyline: encodePolyline(DEMO_MARGINAL_COORDS),
    starred: true,
  },
  {
    id: '9003',
    name: 'PAULISTA NIGHT SPRINT',
    distanceM: 6450,
    elevationGainM: 98,
    estimatedTimeS: 1120,
    summaryPolyline: encodePolyline(DEMO_PAULISTA_COORDS),
    starred: false,
  },
];

export const DEMO_STRAVA_ACTIVITIES: StravaActivityItem[] = [
  {
    id: 'act-101',
    name: 'MIDNIGHT GHOST LOOP',
    sportType: 'Ride',
    distanceM: 22480,
    movingTimeS: 3810,
    elevationGainM: 215,
    averageSpeedMs: 5.9,
    startDate: '2026-12-19T22:14:00Z',
    summaryPolyline: encodePolyline(DEMO_IBIRAPUERA_COORDS),
  },
  {
    id: 'act-102',
    name: 'DAWN MARGINAL TEMPO',
    sportType: 'Ride',
    distanceM: 31200,
    movingTimeS: 4620,
    elevationGainM: 120,
    averageSpeedMs: 6.75,
    startDate: '2026-12-17T06:05:00Z',
    summaryPolyline: encodePolyline(DEMO_MARGINAL_COORDS),
  },
];
