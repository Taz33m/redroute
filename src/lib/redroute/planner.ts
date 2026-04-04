import 'server-only';

import cdtaSnapshotData from '@/data/cdta_troy_routes.json';
import {
  PUBLIC_SAFETY_CONTACTS,
  SHUTTLE_DEFAULT_HEADWAYS,
  SHUTTLE_SERVICE_WINDOWS,
  TIER1_BOUNDS,
  TRANSIT_ACCESS_MAX_TOTAL_METERS,
  WALK_ACCESS_MAX_METERS,
} from '@/lib/redroute/config';
import { analyzeWalkingRoute, getSafetySnapshotMeta } from '@/lib/redroute/safety';
import type {
  ConfidenceLevel,
  CoverageTier,
  EscalationRecommendation,
  RedRouteRequest,
  RedRouteResponse,
  RiskLevel,
  RouteHotspot,
  RouteOption,
  RouteSegment,
  SafetyFactor,
  TransitContext,
  TransitStopView,
} from '@/lib/redroute/types';

const SHUTTLE_API_BASE = 'https://api-shuttles.rpi.edu/api';
const MAPBOX_ACCESS_TOKEN = process.env.MAPBOX_ACCESS_TOKEN ?? process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

type Coordinate = [number, number];

type RawMapboxStep = {
  name?: string;
  distance?: number;
  duration?: number;
  maneuver?: {
    location?: Coordinate;
  };
};

type RawMapboxLeg = {
  steps?: RawMapboxStep[];
};

type RawMapboxRoute = {
  distance: number;
  duration: number;
  geometry: {
    type: 'LineString';
    coordinates: Coordinate[];
  };
  legs?: RawMapboxLeg[];
};

type RawMapboxResponse = {
  routes?: RawMapboxRoute[];
};

interface ShuttleRouteStop {
  key: string;
  name: string;
  coordinates: Coordinate;
  offsetMinutes: number;
}

interface ShuttleRouteState {
  id: 'NORTH' | 'WEST' | string;
  label: string;
  color: string;
  loopMinutes: number;
  headwayMinutes: number;
  live: boolean;
  serviceActive: boolean;
  stops: ShuttleRouteStop[];
  shape: Coordinate[];
}

interface CdtaStop {
  stopId: string;
  name: string;
  coordinates: Coordinate;
  sequence: number;
  minutesFromStart: number;
}

interface CdtaDirection {
  routeShortName: string;
  routeLongName: string;
  routeColor: string;
  directionId: number;
  headsign: string;
  averageHeadwayMinutes: number | null;
  stops: CdtaStop[];
  shape: Coordinate[];
}

interface CdtaSnapshot {
  routes: Record<
    string,
    {
      routeId: string;
      shortName: string;
      longName: string;
      description: string;
      color: string;
      textColor: string;
      directions: Record<
        string,
        {
          directionId: number;
          headsign: string;
          serviceId: string;
          shapeId: string;
          averageHeadwayMinutes: number | null;
          stops: Array<{
            stopId: string;
            gtfsStopId: string;
            name: string;
            lat: number;
            lng: number;
            sequence: number;
            minutesFromStart: number;
            url: string;
          }>;
          shape: Coordinate[];
        }
      >;
    }
  >;
}

interface WalkAnalysis {
  risk: number;
  hotspots: RouteHotspot[];
  safetyFactors: SafetyFactor[];
  corridorLabels: string[];
  usedFallbackData: boolean;
  topTrafficCorridor?: string;
  topCrashCorridor?: string;
  topDisruptionCorridor?: string;
  topAccessibleCorridor?: string;
}

interface RouteDraft {
  id: string;
  modePlan: RouteOption['modePlan'];
  title: string;
  segments: RouteSegment[];
  riskScore: number;
  coverageTier: CoverageTier;
  reasons: string[];
  hotspots: RouteHotspot[];
  safetyFactors: SafetyFactor[];
  liveTransit: boolean;
  fallbackMode: string[];
  confidenceCap?: ConfidenceLevel;
}

interface AnalyzedWalkingSegment {
  route: RawMapboxRoute;
  segment: RouteSegment;
  analysis: WalkAnalysis;
}

interface ShuttleLegMatch {
  route: ShuttleRouteState;
  board: ShuttleRouteStop;
  alight: ShuttleRouteStop;
  boardDistance: number;
  alightDistance: number;
  rideMinutes: number;
  routeScore: number;
}

interface CdtaLegMatch {
  direction: CdtaDirection;
  board: CdtaStop;
  alight: CdtaStop;
  boardDistance: number;
  alightDistance: number;
  rideMinutes: number;
  routeScore: number;
}

interface TransitLegOptions<T extends { coordinates: Coordinate }> {
  boardFilter?: (item: T) => boolean;
  alightFilter?: (item: T) => boolean;
  boardMaxDistance?: number;
  alightMaxDistance?: number;
  totalWalkMaxMeters?: number;
}

const VALIDATED_MIXED_HUB = {
  id: 'walkover',
  label: 'Walkover',
  shuttleStopKeys: ['STUDENT_UNION', 'STUDENT_UNION_RETURN'],
  cdtaStopPatterns: ['15th st & rpi walk over bridge', '15th st & peoples ave'],
} as const;

const MIXED_SHUTTLE_ROUTE_IDS = new Set(['NORTH', 'WEST']);
const MIXED_CDTA_ROUTE_IDS = new Set(['87', '286', '289']);
const MIXED_TRANSFER_MAX_METERS = 300;
const MIXED_TOTAL_WALK_MAX_METERS = 1800;
const MIXED_TRANSFER_BUFFER_MINUTES = 4;
const MIXED_TRANSFER_RISK = 6;

const cdtaSnapshot = cdtaSnapshotData as unknown as CdtaSnapshot;
const safetySnapshotMeta = getSafetySnapshotMeta();

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function toRadians(value: number) {
  return (value * Math.PI) / 180;
}

function haversineMeters(a: Coordinate, b: Coordinate) {
  const earthRadius = 6371000;
  const deltaLat = toRadians(b[1] - a[1]);
  const deltaLng = toRadians(b[0] - a[0]);
  const lat1 = toRadians(a[1]);
  const lat2 = toRadians(b[1]);
  const sinLat = Math.sin(deltaLat / 2);
  const sinLng = Math.sin(deltaLng / 2);
  const base = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * earthRadius * Math.atan2(Math.sqrt(base), Math.sqrt(1 - base));
}

function round(value: number) {
  return Math.round(value);
}

function getEasternParts(timeContext?: string) {
  const date = timeContext ? new Date(timeContext) : new Date();
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const weekday = read('weekday').toLowerCase();
  const hour = Number.parseInt(read('hour'), 10);
  const minute = Number.parseInt(read('minute'), 10);
  return {
    weekday,
    hour: Number.isFinite(hour) ? hour : 12,
    minute: Number.isFinite(minute) ? minute : 0,
  };
}

function isWithinTier1(coordinate: Coordinate) {
  return (
    coordinate[0] >= TIER1_BOUNDS.minLng &&
    coordinate[0] <= TIER1_BOUNDS.maxLng &&
    coordinate[1] >= TIER1_BOUNDS.minLat &&
    coordinate[1] <= TIER1_BOUNDS.maxLat
  );
}

function getCoverageTier(origin: Coordinate, destination: Coordinate): CoverageTier {
  return isWithinTier1(origin) && isWithinTier1(destination) ? 'tier1' : 'tier2';
}

function getShuttleDayWindow(weekday: string) {
  if (weekday === 'saturday') {
    return SHUTTLE_SERVICE_WINDOWS.saturday;
  }
  if (weekday === 'sunday') {
    return SHUTTLE_SERVICE_WINDOWS.sunday;
  }
  return SHUTTLE_SERVICE_WINDOWS.weekday;
}

function isShuttleServiceActive(timeContext?: string) {
  const { weekday, hour } = getEasternParts(timeContext);
  const window = getShuttleDayWindow(weekday);
  return hour >= window.startHour && hour < window.endHour;
}

function isLateNight(timeContext?: string) {
  const { hour } = getEasternParts(timeContext);
  return hour >= 21 || hour < 5;
}

function getRiskLevel(safetyScore: number): RiskLevel {
  if (safetyScore >= 72) {
    return 'low';
  }
  if (safetyScore >= 52) {
    return 'moderate';
  }
  if (safetyScore >= 34) {
    return 'high';
  }
  return 'extreme';
}

function minConfidence(values: ConfidenceLevel[]): ConfidenceLevel {
  if (values.includes('low')) {
    return 'low';
  }
  if (values.includes('medium')) {
    return 'medium';
  }
  return 'high';
}

function titleCase(value: string) {
  return value
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function uniqueStrings(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function normalizeTransitName(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function dedupeStops(stops: TransitStopView[]) {
  const seen = new Set<string>();
  return stops.filter((stop) => {
    const key = `${stop.provider}:${stop.id}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function lineThroughCoordinates(coordinates: Coordinate[]) {
  return {
    type: 'LineString' as const,
    coordinates,
  };
}

function directLine(origin: Coordinate, destination: Coordinate) {
  return lineThroughCoordinates([origin, destination]);
}

function directDistance(coordinates: Coordinate[]) {
  let total = 0;
  for (let index = 1; index < coordinates.length; index += 1) {
    total += haversineMeters(coordinates[index - 1], coordinates[index]);
  }
  return total;
}

function formatMinutes(minutes: number) {
  if (minutes < 60) {
    return `${round(minutes)} min`;
  }
  const hours = Math.floor(minutes / 60);
  const remainder = round(minutes % 60);
  if (!remainder) {
    return `${hours} hr`;
  }
  return `${hours} hr ${remainder} min`;
}

async function fetchJson<T>(url: string) {
  const response = await fetch(url, {
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`Request failed for ${url}: ${response.status}`);
  }

  return (await response.json()) as T;
}

async function fetchWalkingRoute(origin: Coordinate, destination: Coordinate, alternatives = false) {
  if (!MAPBOX_ACCESS_TOKEN) {
    throw new Error('Missing MAPBOX_ACCESS_TOKEN');
  }

  const url = new URL(
    `https://api.mapbox.com/directions/v5/mapbox/walking/${origin[0]},${origin[1]};${destination[0]},${destination[1]}`,
  );
  url.searchParams.set('geometries', 'geojson');
  url.searchParams.set('overview', 'full');
  url.searchParams.set('steps', 'true');
  url.searchParams.set('alternatives', alternatives ? 'true' : 'false');
  url.searchParams.set('access_token', MAPBOX_ACCESS_TOKEN);

  const data = await fetchJson<RawMapboxResponse>(url.toString());
  return data.routes ?? [];
}

function buildFallbackWalkRoute(origin: Coordinate, destination: Coordinate): RawMapboxRoute {
  const distance = haversineMeters(origin, destination);
  return {
    distance,
    duration: distance / 1.25,
    geometry: directLine(origin, destination),
    legs: [
      {
        steps: [
          {
            name: 'Direct campus route',
            distance,
            duration: distance / 1.25,
            maneuver: {
              location: origin,
            },
          },
        ],
      },
    ],
  };
}

function normalizeShuttleRoutes(rawRoutes: Record<string, unknown>, liveAvailable: boolean, timeContext?: string) {
  return Object.entries(rawRoutes)
    .map(([routeId, payload]) => {
      const value = payload as {
        COLOR?: string;
        STOPS?: string[];
        ROUTES?: Array<Array<[number, number]>>;
        [key: string]: unknown;
      };
      const stopKeys = value.STOPS ?? [];
      const stops = stopKeys
        .map((key) => {
          const stopData = value[key] as { COORDINATES?: [number, number]; OFFSET?: number; NAME?: string } | undefined;
          if (!stopData?.COORDINATES) {
            return null;
          }
          const [lat, lng] = stopData.COORDINATES;
          return {
            key,
            name: stopData.NAME ?? titleCase(key.replaceAll('_', ' ')),
            coordinates: [lng, lat] as Coordinate,
            offsetMinutes: stopData.OFFSET ?? 0,
          } satisfies ShuttleRouteStop;
        })
        .filter((stop): stop is ShuttleRouteStop => Boolean(stop));
      const shape = (value.ROUTES?.[0] ?? []).map(([lat, lng]) => [lng, lat] as Coordinate);
      const loopMinutes = Math.max(...stops.map((stop) => stop.offsetMinutes), 18) + 4;
      return {
        id: routeId,
        label: routeId === 'NORTH' ? 'North shuttle' : routeId === 'WEST' ? 'West shuttle' : titleCase(routeId),
        color: value.COLOR ?? '#991b1b',
        loopMinutes,
        headwayMinutes:
          routeId === 'NORTH'
            ? SHUTTLE_DEFAULT_HEADWAYS.NORTH
            : routeId === 'WEST'
              ? SHUTTLE_DEFAULT_HEADWAYS.WEST
              : 15,
        live: liveAvailable,
        serviceActive: isShuttleServiceActive(timeContext),
        stops,
        shape,
      } satisfies ShuttleRouteState;
    })
    .filter((route) => route.stops.length >= 2);
}

async function fetchShuttleRoutes(timeContext?: string) {
  try {
    const [routesResult, locationsResult, etasResult] = await Promise.allSettled([
      fetchJson<Record<string, unknown>>(`${SHUTTLE_API_BASE}/routes`),
      fetchJson<Record<string, unknown>>(`${SHUTTLE_API_BASE}/locations`),
      fetchJson<Record<string, unknown>>(`${SHUTTLE_API_BASE}/etas`),
    ]);

    if (routesResult.status !== 'fulfilled') {
      return [] as ShuttleRouteState[];
    }

    const hasLiveLocations = locationsResult.status === 'fulfilled' && Object.keys(locationsResult.value).length > 0;
    const hasLiveEtas = etasResult.status === 'fulfilled' && Object.keys(etasResult.value).length > 0;
    return normalizeShuttleRoutes(routesResult.value, hasLiveLocations || hasLiveEtas, timeContext);
  } catch {
    return [] as ShuttleRouteState[];
  }
}

function getNearbyTransitRanks<T extends { coordinates: Coordinate }>(
  point: Coordinate,
  items: T[],
  maxDistance = WALK_ACCESS_MAX_METERS,
  limit = 4,
) {
  return items
    .map((item) => ({ item, distance: haversineMeters(point, item.coordinates) }))
    .filter((entry) => entry.distance <= maxDistance)
    .sort((left, right) => left.distance - right.distance)
    .slice(0, limit);
}

function getBestShuttleLeg(
  origin: Coordinate,
  destination: Coordinate,
  route: ShuttleRouteState,
  options: TransitLegOptions<ShuttleRouteStop> = {},
) {
  const boards = getNearbyTransitRanks(
    origin,
    route.stops.filter((stop) => (options.boardFilter ? options.boardFilter(stop) : true)),
    options.boardMaxDistance ?? WALK_ACCESS_MAX_METERS,
  );
  const alights = getNearbyTransitRanks(
    destination,
    route.stops.filter((stop) => (options.alightFilter ? options.alightFilter(stop) : true)),
    options.alightMaxDistance ?? WALK_ACCESS_MAX_METERS,
  );

  let best: ShuttleLegMatch | null = null;

  boards.forEach((boardEntry) => {
    alights.forEach((alightEntry) => {
      if (boardEntry.item.key === alightEntry.item.key) {
        return;
      }

      const rideMinutes =
        alightEntry.item.offsetMinutes >= boardEntry.item.offsetMinutes
          ? alightEntry.item.offsetMinutes - boardEntry.item.offsetMinutes
          : route.loopMinutes - boardEntry.item.offsetMinutes + alightEntry.item.offsetMinutes;

      if (rideMinutes <= 2) {
        return;
      }

      const totalWalk = boardEntry.distance + alightEntry.distance;
      if (totalWalk > (options.totalWalkMaxMeters ?? TRANSIT_ACCESS_MAX_TOTAL_METERS)) {
        return;
      }

      const routeScore = totalWalk + rideMinutes * 28;
      if (!best || routeScore < best.routeScore) {
        best = {
          route,
          board: boardEntry.item,
          alight: alightEntry.item,
          boardDistance: boardEntry.distance,
          alightDistance: alightEntry.distance,
          rideMinutes,
          routeScore,
        };
      }
    });
  });

  return best;
}

function getBestCdtaLeg(
  origin: Coordinate,
  destination: Coordinate,
  direction: CdtaDirection,
  options: TransitLegOptions<CdtaStop> = {},
) {
  const boards = getNearbyTransitRanks(
    origin,
    direction.stops.filter((stop) => (options.boardFilter ? options.boardFilter(stop) : true)),
    options.boardMaxDistance ?? WALK_ACCESS_MAX_METERS,
  );
  const alights = getNearbyTransitRanks(
    destination,
    direction.stops.filter((stop) => (options.alightFilter ? options.alightFilter(stop) : true)),
    options.alightMaxDistance ?? WALK_ACCESS_MAX_METERS,
  );

  let best: CdtaLegMatch | null = null;

  boards.forEach((boardEntry) => {
    alights.forEach((alightEntry) => {
      if (boardEntry.item.sequence >= alightEntry.item.sequence) {
        return;
      }

      const rideMinutes = alightEntry.item.minutesFromStart - boardEntry.item.minutesFromStart;
      if (rideMinutes <= 1) {
        return;
      }

      const totalWalk = boardEntry.distance + alightEntry.distance;
      if (totalWalk > (options.totalWalkMaxMeters ?? TRANSIT_ACCESS_MAX_TOTAL_METERS)) {
        return;
      }

      const routeScore = totalWalk + rideMinutes * 22;
      if (!best || routeScore < best.routeScore) {
        best = {
          direction,
          board: boardEntry.item,
          alight: alightEntry.item,
          boardDistance: boardEntry.distance,
          alightDistance: alightEntry.distance,
          rideMinutes,
          routeScore,
        };
      }
    });
  });

  return best;
}

async function buildWalkingSegment(origin: Coordinate, destination: Coordinate, id: string, startLabel: string, endLabel: string) {
  const routes = await fetchWalkingRoute(origin, destination, false).catch(() => []);
  const route = routes[0] ?? buildFallbackWalkRoute(origin, destination);
  return {
    route,
    segment: {
      id,
      type: 'walk' as const,
      provider: 'mapbox' as const,
      mode: 'walk' as const,
      name: `Walk to ${endLabel}`,
      startLabel,
      endLabel,
      geometry: route.geometry,
      durationMinutes: route.duration / 60,
      distanceMeters: route.distance,
      confidence: routes[0] ? ('high' as const) : ('medium' as const),
    },
  };
}

async function buildAnalyzedWalkingSegment(
  origin: Coordinate,
  destination: Coordinate,
  id: string,
  startLabel: string,
  endLabel: string,
  name?: string,
  waitMinutes?: number,
): Promise<AnalyzedWalkingSegment> {
  const base = await buildWalkingSegment(origin, destination, id, startLabel, endLabel);
  return {
    route: base.route,
    segment: {
      ...base.segment,
      ...(name ? { name } : {}),
      ...(typeof waitMinutes === 'number' ? { waitMinutes } : {}),
    },
    analysis: analyzeWalkingRoute(base.route),
  };
}

function buildCircularStopGeometry(stops: ShuttleRouteStop[], boardIndex: number, alightIndex: number) {
  const coordinates: Coordinate[] = [];
  let current = boardIndex;
  const guard = stops.length + 2;

  for (let count = 0; count < guard; count += 1) {
    coordinates.push(stops[current].coordinates);
    if (current === alightIndex) {
      break;
    }
    current = (current + 1) % stops.length;
  }

  return lineThroughCoordinates(coordinates);
}

function buildTransitStopLine(stops: CdtaStop[], boardIndex: number, alightIndex: number) {
  return lineThroughCoordinates(stops.slice(boardIndex, alightIndex + 1).map((stop) => stop.coordinates));
}

function buildShuttleRide(match: ShuttleLegMatch, id: string) {
  const boardIndex = match.route.stops.findIndex((stop) => stop.key === match.board.key);
  const alightIndex = match.route.stops.findIndex((stop) => stop.key === match.alight.key);
  const geometry = buildCircularStopGeometry(match.route.stops, boardIndex, alightIndex);
  const waitMinutes = match.route.live
    ? Math.max(4, match.route.headwayMinutes / 2)
    : Math.max(6, match.route.headwayMinutes * 0.75);

  return {
    segment: {
      id,
      type: 'transit' as const,
      provider: 'rpi-shuttle' as const,
      mode: 'shuttle' as const,
      name: match.route.label,
      startLabel: match.board.name,
      endLabel: match.alight.name,
      geometry,
      durationMinutes: match.rideMinutes,
      distanceMeters: directDistance(geometry.coordinates),
      waitMinutes,
      live: match.route.live,
      confidence: match.route.live ? ('high' as const) : ('medium' as const),
    },
    waitMinutes,
    waitFactor: {
      kind: 'wait' as const,
      label: `${match.route.label} wait`,
      impact: Number((waitMinutes * 1.6).toFixed(1)),
      details: match.route.live
        ? `Estimated shuttle wait is about ${formatMinutes(waitMinutes)}.`
        : `Schedule fallback adds about ${formatMinutes(waitMinutes)} of wait time.`,
    },
    fallbackMode: match.route.live ? [] : ['shuttle-schedule'],
    liveTransit: match.route.live,
  };
}

function buildCdtaRide(match: CdtaLegMatch, id: string) {
  const boardIndex = match.direction.stops.findIndex((stop) => stop.stopId === match.board.stopId);
  const alightIndex = match.direction.stops.findIndex((stop) => stop.stopId === match.alight.stopId);
  const geometry = buildTransitStopLine(match.direction.stops, boardIndex, alightIndex);
  const waitMinutes = Math.max(6, (match.direction.averageHeadwayMinutes ?? 24) / 2);

  return {
    segment: {
      id,
      type: 'transit' as const,
      provider: 'cdta' as const,
      mode: 'cdta' as const,
      name: `CDTA ${match.direction.routeShortName} to ${match.direction.headsign}`,
      startLabel: match.board.name,
      endLabel: match.alight.name,
      geometry,
      durationMinutes: match.rideMinutes,
      distanceMeters: directDistance(geometry.coordinates),
      waitMinutes,
      live: false,
      confidence: 'medium' as const,
    },
    waitMinutes,
    waitFactor: {
      kind: 'wait' as const,
      label: `CDTA ${match.direction.routeShortName} wait`,
      impact: Number((waitMinutes * 1.9).toFixed(1)),
      details: `Schedule-based wait estimate is about ${formatMinutes(waitMinutes)}.`,
    },
    confidenceFactor: {
      kind: 'confidence' as const,
      label: 'CDTA confidence',
      impact: 6,
      details: 'This option uses GTFS schedule data plus local stop enrichment, not live bus tracking.',
    },
    fallbackMode: ['cdta-static'],
  };
}

function calculateCoveragePenalty(coverageTier: CoverageTier) {
  return coverageTier === 'tier2' ? 8 : 0;
}

function calculateLateNightPenalty(timeContext?: string) {
  return isLateNight(timeContext) ? 10 : 0;
}

function summarizeWalkReasons(analysis: WalkAnalysis) {
  const reasons: string[] = [];

  if (analysis.topTrafficCorridor) {
    reasons.push(`Avoids extra time on ${analysis.topTrafficCorridor} when possible.`);
  }

  if (analysis.topCrashCorridor && analysis.topCrashCorridor !== analysis.topTrafficCorridor) {
    reasons.push(`Recent pedestrian and bicyclist crash burden is highest around ${analysis.topCrashCorridor}.`);
  }

  if (
    analysis.topDisruptionCorridor &&
    analysis.topDisruptionCorridor !== analysis.topTrafficCorridor &&
    analysis.topDisruptionCorridor !== analysis.topCrashCorridor
  ) {
    reasons.push(`Recurring 511 disruption history is highest around ${analysis.topDisruptionCorridor}.`);
  }

  if (analysis.topAccessibleCorridor) {
    reasons.push(`Confirmed NYSDOT sidewalk or curb-ramp coverage slightly helps on ${analysis.topAccessibleCorridor}.`);
  }

  if (analysis.usedFallbackData) {
    reasons.push('Part of this safety score still uses RedRoute corridor fallback priors where DMV crash data is coarse.');
  }

  return reasons;
}

function dedupeHotspots(hotspots: RouteHotspot[]) {
  const seen = new Set<string>();
  return hotspots.filter((hotspot) => {
    if (seen.has(hotspot.id)) {
      return false;
    }
    seen.add(hotspot.id);
    return true;
  });
}

function enrichComparativeReasons(routes: RouteOption[]) {
  const recommended = routes[0];
  if (!recommended) {
    return routes;
  }

  const firstAlternative = routes[1];
  if (firstAlternative) {
    const hotspotLabel = firstAlternative.hotspots[0]?.label;
    const comparison = hotspotLabel
      ? `Lower crash, traffic, and disruption exposure than ${firstAlternative.title.toLowerCase()}, especially around ${hotspotLabel}.`
      : `Lower overall crash, traffic, and disruption exposure than ${firstAlternative.title.toLowerCase()}.`;
    recommended.reasons = uniqueStrings([comparison, ...recommended.reasons]).slice(0, 3);
  }

  routes.slice(1).forEach((route) => {
    const hotspotLabel = route.hotspots[0]?.label;
    if (!hotspotLabel) {
      return;
    }
    route.reasons = uniqueStrings([
      `More exposed than ${recommended.title.toLowerCase()} because it spends longer on ${hotspotLabel}.`,
      ...route.reasons,
    ]).slice(0, 3);
  });

  return routes;
}

function isValidMixedCdtaHubStop(stop: CdtaStop) {
  const normalizedName = normalizeTransitName(stop.name);
  return VALIDATED_MIXED_HUB.cdtaStopPatterns.some((pattern) => normalizedName.includes(pattern));
}

function shouldKeepMixedCandidate(candidate: RouteOption, comparisonRoutes: RouteOption[]) {
  if (
    comparisonRoutes.some(
      (route) => route.id !== candidate.id && route.safetyScore >= candidate.safetyScore && route.durationMinutes <= candidate.durationMinutes,
    )
  ) {
    return false;
  }

  const directWalk = comparisonRoutes.find((route) => route.modePlan === 'walk');
  if (
    directWalk &&
    candidate.durationMinutes > directWalk.durationMinutes + 20 &&
    candidate.safetyScore < directWalk.safetyScore + 5
  ) {
    return false;
  }

  return true;
}

function finalizeRouteDraft(draft: RouteDraft, timeContext?: string): RouteOption {
  const durationMinutes = draft.segments.reduce(
    (total, segment) => total + segment.durationMinutes + (segment.waitMinutes ?? 0),
    0,
  );
  const walkingMinutes = draft.segments
    .filter((segment) => segment.type === 'walk')
    .reduce((total, segment) => total + segment.durationMinutes, 0);
  const waitMinutes = draft.segments.reduce((total, segment) => total + (segment.waitMinutes ?? 0), 0);
  const distanceMeters = draft.segments.reduce((total, segment) => total + segment.distanceMeters, 0);
  const riskScore = clamp(
    draft.riskScore + calculateCoveragePenalty(draft.coverageTier) + calculateLateNightPenalty(timeContext),
    0,
    100,
  );
  const safetyScore = clamp(100 - riskScore, 0, 100);
  const confidence = minConfidence([
    ...draft.segments.map((segment) => segment.confidence),
    ...(draft.confidenceCap ? [draft.confidenceCap] : []),
  ]);
  const riskLevel = getRiskLevel(safetyScore);

  const safetyFactors = [...draft.safetyFactors];
  if (draft.coverageTier === 'tier2') {
    safetyFactors.push({
      kind: 'coverage',
      label: 'Tier 2 coverage',
      impact: 8,
      details: 'This trip extends beyond the strongest RPI/Troy safety corridor coverage.',
    });
  }
  if (isLateNight(timeContext)) {
    safetyFactors.push({
      kind: 'late-night',
      label: 'Late-night exposure',
      impact: 10,
      details: 'RedRoute adds caution after 9 PM because long outdoor segments feel riskier.',
    });
  }

  return {
    id: draft.id,
    modePlan: draft.modePlan,
    title: draft.title,
    segments: draft.segments,
    durationMinutes: Number(durationMinutes.toFixed(1)),
    walkingMinutes: Number(walkingMinutes.toFixed(1)),
    waitMinutes: Number(waitMinutes.toFixed(1)),
    distanceMeters: round(distanceMeters),
    safetyScore: Number(safetyScore.toFixed(1)),
    riskScore: Number(riskScore.toFixed(1)),
    riskLevel,
    confidence,
    coverageTier: draft.coverageTier,
    reasons: uniqueStrings(draft.reasons).slice(0, 3),
    hotspots: draft.hotspots.slice(0, 3),
    safetyFactors,
    liveTransit: draft.liveTransit,
    fallbackMode: uniqueStrings(draft.fallbackMode),
  };
}

async function buildWalkCandidates(origin: Coordinate, destination: Coordinate, coverageTier: CoverageTier) {
  const routes = await fetchWalkingRoute(origin, destination, true).catch(() => []);
  const walkRoutes = routes.length ? routes.slice(0, 3) : [buildFallbackWalkRoute(origin, destination)];

  return walkRoutes.map((route, index) => {
    const analysis = analyzeWalkingRoute(route);
    const dataBackedReasons = summarizeWalkReasons(analysis);
    const draft: RouteDraft = {
      id: `walk-${index + 1}`,
      modePlan: 'walk',
      title: index === 0 ? 'Direct walk' : `Walking alternative ${index + 1}`,
      segments: [
        {
          id: `walk-segment-${index + 1}`,
          type: 'walk',
          provider: 'mapbox',
          mode: 'walk',
          name: index === 0 ? 'Direct walk' : `Walking alternative ${index + 1}`,
          startLabel: 'Current location',
          endLabel: 'Destination',
          geometry: route.geometry,
          durationMinutes: route.duration / 60,
          distanceMeters: route.distance,
          confidence: routes[index] ? 'high' : 'medium',
        },
      ],
      riskScore: 16 + analysis.risk,
      coverageTier,
      reasons: analysis.corridorLabels.length
        ? uniqueStrings([
            `Keeps you fully on foot, but leaves you exposed on ${analysis.corridorLabels[0]}.`,
            ...dataBackedReasons,
            'Fastest if you do not want to wait for transit.',
          ])
        : ['Most direct option with no transit wait.'],
      hotspots: analysis.hotspots,
      safetyFactors: analysis.safetyFactors,
      liveTransit: false,
      fallbackMode: uniqueStrings([
        ...(routes[index] ? [] : ['mapbox-walk-fallback']),
        ...(analysis.usedFallbackData ? ['nys-data-fallback'] : []),
      ]),
    };

    return finalizeRouteDraft(draft);
  });
}

async function buildShuttleCandidates(origin: Coordinate, destination: Coordinate, coverageTier: CoverageTier, timeContext?: string) {
  const shuttleRoutes = await fetchShuttleRoutes(timeContext);
  const candidates = shuttleRoutes
    .filter((route) => route.serviceActive)
    .map((route) => getBestShuttleLeg(origin, destination, route))
    .filter((candidate): candidate is ShuttleLegMatch => Boolean(candidate))
    .sort((left, right) => left.routeScore - right.routeScore)
    .slice(0, 2);

  return Promise.all(
    candidates.map(async (candidate, index) => {
      const ride = buildShuttleRide(candidate, `shuttle-ride-${index}`);
      const [access, egress] = await Promise.all([
        buildAnalyzedWalkingSegment(
          origin,
          candidate.board.coordinates,
          `shuttle-access-${index}`,
          'Current location',
          candidate.board.name,
        ),
        buildAnalyzedWalkingSegment(
          candidate.alight.coordinates,
          destination,
          `shuttle-egress-${index}`,
          candidate.alight.name,
          'Destination',
          `Walk from ${candidate.alight.name}`,
        ),
      ]);

      const draft: RouteDraft = {
        id: `shuttle-${candidate.route.id.toLowerCase()}`,
        modePlan: 'shuttle',
        title: `${candidate.route.label} assist`,
        segments: [
          access.segment,
          ride.segment,
          egress.segment,
        ],
        riskScore:
          9 +
          access.analysis.risk +
          egress.analysis.risk +
          ride.waitFactor.impact +
          (candidate.route.live ? 0 : 5),
        coverageTier,
        reasons: uniqueStrings([
          `Uses the ${candidate.route.label.toLowerCase()} to replace ${formatMinutes(candidate.rideMinutes)} of exposed walking.`,
          `Cuts your outdoor time to about ${formatMinutes(access.segment.durationMinutes + egress.segment.durationMinutes)}.`,
          ...summarizeWalkReasons(access.analysis),
          ...summarizeWalkReasons(egress.analysis),
          candidate.route.live ? 'Live shuttle data is active for this option.' : 'Using schedule-based shuttle timing right now.',
        ]),
        hotspots: dedupeHotspots([...access.analysis.hotspots, ...egress.analysis.hotspots]).slice(0, 3),
        safetyFactors: [
          ...access.analysis.safetyFactors,
          ...egress.analysis.safetyFactors,
          ride.waitFactor,
        ],
        liveTransit: candidate.route.live,
        fallbackMode: uniqueStrings([
          ...ride.fallbackMode,
          ...(access.analysis.usedFallbackData || egress.analysis.usedFallbackData ? ['nys-data-fallback'] : []),
        ]),
      };

      return finalizeRouteDraft(draft, timeContext);
    }),
  );
}

function getCdtaDirections() {
  return Object.values(cdtaSnapshot.routes).flatMap((route) =>
    Object.values(route.directions).map((direction) => ({
      routeShortName: route.shortName,
      routeLongName: route.longName,
      routeColor: route.color,
      directionId: direction.directionId,
      headsign: direction.headsign,
      averageHeadwayMinutes: direction.averageHeadwayMinutes,
      stops: direction.stops.map((stop) => ({
        stopId: stop.stopId,
        name: stop.name,
        coordinates: [stop.lng, stop.lat] as Coordinate,
        sequence: stop.sequence,
        minutesFromStart: stop.minutesFromStart,
      })),
      shape: direction.shape,
    })) satisfies CdtaDirection[],
  );
}

async function buildCdtaCandidates(origin: Coordinate, destination: Coordinate, coverageTier: CoverageTier, timeContext?: string) {
  const directionCandidates = getCdtaDirections()
    .map((direction) => getBestCdtaLeg(origin, destination, direction))
    .filter((candidate): candidate is CdtaLegMatch => Boolean(candidate))
    .sort((left, right) => left.routeScore - right.routeScore)
    .slice(0, 3);

  return Promise.all(
    directionCandidates.map(async (candidate, index) => {
      const ride = buildCdtaRide(candidate, `cdta-ride-${index}`);
      const [access, egress] = await Promise.all([
        buildAnalyzedWalkingSegment(
          origin,
          candidate.board.coordinates,
          `cdta-access-${index}`,
          'Current location',
          candidate.board.name,
        ),
        buildAnalyzedWalkingSegment(
          candidate.alight.coordinates,
          destination,
          `cdta-egress-${index}`,
          candidate.alight.name,
          'Destination',
          `Walk from ${candidate.alight.name}`,
        ),
      ]);

      const draft: RouteDraft = {
        id: `cdta-${candidate.direction.routeShortName}-${candidate.direction.directionId}`,
        modePlan: 'cdta',
        title: `CDTA ${candidate.direction.routeShortName}`,
        segments: [
          access.segment,
          ride.segment,
          egress.segment,
        ],
        riskScore:
          12 +
          access.analysis.risk +
          egress.analysis.risk +
          ride.waitFactor.impact +
          ride.confidenceFactor.impact,
        coverageTier,
        reasons: uniqueStrings([
          `Uses CDTA route ${candidate.direction.routeShortName} to reduce your outdoor walking.`,
          `Good fit when you want a safer Troy connection without staying on foot the whole way.`,
          ...summarizeWalkReasons(access.analysis),
          ...summarizeWalkReasons(egress.analysis),
          'CDTA timing is based on static schedule data in this MVP.',
        ]),
        hotspots: dedupeHotspots([...access.analysis.hotspots, ...egress.analysis.hotspots]).slice(0, 3),
        safetyFactors: [
          ...access.analysis.safetyFactors,
          ...egress.analysis.safetyFactors,
          ride.waitFactor,
          ride.confidenceFactor,
        ],
        liveTransit: false,
        fallbackMode: uniqueStrings([
          ...ride.fallbackMode,
          ...(access.analysis.usedFallbackData || egress.analysis.usedFallbackData ? ['nys-data-fallback'] : []),
        ]),
      };

      return finalizeRouteDraft(draft, timeContext);
    }),
  );
}

async function buildMixedCandidates(origin: Coordinate, destination: Coordinate, coverageTier: CoverageTier, timeContext?: string) {
  const shuttleRoutes = (await fetchShuttleRoutes(timeContext)).filter(
    (route) => route.serviceActive && MIXED_SHUTTLE_ROUTE_IDS.has(route.id),
  );
  const cdtaDirections = getCdtaDirections().filter((direction) => MIXED_CDTA_ROUTE_IDS.has(direction.routeShortName));

  const shuttleToHubLegs = shuttleRoutes.flatMap((route) =>
    route.stops
      .filter((stop) => VALIDATED_MIXED_HUB.shuttleStopKeys.includes(stop.key))
      .map((stop) =>
        getBestShuttleLeg(origin, stop.coordinates, route, {
          alightFilter: (candidate) => candidate.key === stop.key,
        }),
      )
      .filter((candidate): candidate is ShuttleLegMatch => Boolean(candidate)),
  );

  const cdtaToHubLegs = cdtaDirections.flatMap((direction) =>
    direction.stops
      .filter((stop) => isValidMixedCdtaHubStop(stop))
      .map((stop) =>
        getBestCdtaLeg(origin, stop.coordinates, direction, {
          alightFilter: (candidate) => candidate.stopId === stop.stopId,
        }),
      )
      .filter((candidate): candidate is CdtaLegMatch => Boolean(candidate)),
  );

  const shuttleFirstCandidates = await Promise.all(
    shuttleToHubLegs.flatMap((shuttleLeg, shuttleIndex) =>
      cdtaDirections.map(async (direction, directionIndex) => {
        const cdtaLeg = getBestCdtaLeg(shuttleLeg.alight.coordinates, destination, direction, {
          boardFilter: isValidMixedCdtaHubStop,
          boardMaxDistance: MIXED_TRANSFER_MAX_METERS,
        });

        if (!cdtaLeg || cdtaLeg.boardDistance > MIXED_TRANSFER_MAX_METERS) {
          return null;
        }

        const totalOutdoorWalk = shuttleLeg.boardDistance + cdtaLeg.boardDistance + cdtaLeg.alightDistance;
        if (totalOutdoorWalk > MIXED_TOTAL_WALK_MAX_METERS) {
          return null;
        }

        const [access, transfer, egress] = await Promise.all([
          buildAnalyzedWalkingSegment(
            origin,
            shuttleLeg.board.coordinates,
            `mixed-shuttle-access-${shuttleIndex}-${directionIndex}`,
            'Current location',
            shuttleLeg.board.name,
          ),
          buildAnalyzedWalkingSegment(
            shuttleLeg.alight.coordinates,
            cdtaLeg.board.coordinates,
            `mixed-shuttle-transfer-${shuttleIndex}-${directionIndex}`,
            shuttleLeg.alight.name,
            cdtaLeg.board.name,
            `Transfer via ${VALIDATED_MIXED_HUB.label}`,
            MIXED_TRANSFER_BUFFER_MINUTES,
          ),
          buildAnalyzedWalkingSegment(
            cdtaLeg.alight.coordinates,
            destination,
            `mixed-shuttle-egress-${shuttleIndex}-${directionIndex}`,
            cdtaLeg.alight.name,
            'Destination',
            `Walk from ${cdtaLeg.alight.name}`,
          ),
        ]);

        const shuttleRide = buildShuttleRide(shuttleLeg, `mixed-shuttle-ride-${shuttleIndex}-${directionIndex}`);
        const cdtaRide = buildCdtaRide(cdtaLeg, `mixed-cdta-ride-${shuttleIndex}-${directionIndex}`);
        const transitReplacementBenefit = Math.min(
          24,
          (shuttleRide.segment.durationMinutes + cdtaRide.segment.durationMinutes) * 0.9,
        );

        return finalizeRouteDraft(
          {
            id: `mixed-shuttle-cdta-${shuttleLeg.route.id.toLowerCase()}-${cdtaLeg.direction.routeShortName}-${cdtaLeg.direction.directionId}-${shuttleIndex}-${directionIndex}`,
            modePlan: 'mixed',
            title: 'Shuttle + CDTA via Walkover',
            segments: [access.segment, shuttleRide.segment, transfer.segment, cdtaRide.segment, egress.segment],
            riskScore:
              11 +
              access.analysis.risk +
              transfer.analysis.risk +
              egress.analysis.risk +
              shuttleRide.waitFactor.impact +
              cdtaRide.waitFactor.impact +
              MIXED_TRANSFER_RISK +
              (shuttleRide.liveTransit ? 0 : 5) +
              cdtaRide.confidenceFactor.impact -
              transitReplacementBenefit,
            coverageTier,
            reasons: uniqueStrings([
              `Uses the ${shuttleLeg.route.label.toLowerCase()} first, then CDTA ${cdtaLeg.direction.routeShortName}, to avoid staying on foot through higher-stress Troy corridors.`,
              `Transfers via the ${VALIDATED_MIXED_HUB.label.toLowerCase()} corridor and keeps outdoor walking to about ${formatMinutes(
                access.segment.durationMinutes + transfer.segment.durationMinutes + egress.segment.durationMinutes,
              )}.`,
              ...summarizeWalkReasons(access.analysis),
              ...summarizeWalkReasons(transfer.analysis),
              ...summarizeWalkReasons(egress.analysis),
              shuttleRide.liveTransit ? 'Live shuttle data is active for the first leg.' : 'The shuttle leg is using schedule-based timing right now.',
              'CDTA timing is based on static schedule data in this MVP.',
            ]),
            hotspots: dedupeHotspots([
              ...access.analysis.hotspots,
              ...transfer.analysis.hotspots,
              ...egress.analysis.hotspots,
            ]).slice(0, 3),
            safetyFactors: [
              ...access.analysis.safetyFactors,
              ...transfer.analysis.safetyFactors,
              ...egress.analysis.safetyFactors,
              shuttleRide.waitFactor,
              cdtaRide.waitFactor,
              {
                kind: 'transfer',
                label: `${VALIDATED_MIXED_HUB.label} transfer`,
                impact: MIXED_TRANSFER_RISK,
                details: `This option adds one transfer plus about ${formatMinutes(MIXED_TRANSFER_BUFFER_MINUTES)} of handoff time.`,
              },
              cdtaRide.confidenceFactor,
            ],
            liveTransit: shuttleRide.liveTransit,
            fallbackMode: uniqueStrings([
              ...shuttleRide.fallbackMode,
              ...cdtaRide.fallbackMode,
              ...(access.analysis.usedFallbackData || transfer.analysis.usedFallbackData || egress.analysis.usedFallbackData
                ? ['nys-data-fallback']
                : []),
            ]),
            confidenceCap: shuttleRide.liveTransit ? 'medium' : 'low',
          },
          timeContext,
        );
      }),
    ),
  );

  const cdtaFirstCandidates = await Promise.all(
    cdtaToHubLegs.flatMap((cdtaLeg, cdtaIndex) =>
      shuttleRoutes.map(async (route, shuttleIndex) => {
        const shuttleLeg = getBestShuttleLeg(cdtaLeg.alight.coordinates, destination, route, {
          boardFilter: (stop) => VALIDATED_MIXED_HUB.shuttleStopKeys.includes(stop.key),
          boardMaxDistance: MIXED_TRANSFER_MAX_METERS,
        });

        if (!shuttleLeg || shuttleLeg.boardDistance > MIXED_TRANSFER_MAX_METERS) {
          return null;
        }

        const totalOutdoorWalk = cdtaLeg.boardDistance + shuttleLeg.boardDistance + shuttleLeg.alightDistance;
        if (totalOutdoorWalk > MIXED_TOTAL_WALK_MAX_METERS) {
          return null;
        }

        const [access, transfer, egress] = await Promise.all([
          buildAnalyzedWalkingSegment(
            origin,
            cdtaLeg.board.coordinates,
            `mixed-cdta-access-${cdtaIndex}-${shuttleIndex}`,
            'Current location',
            cdtaLeg.board.name,
          ),
          buildAnalyzedWalkingSegment(
            cdtaLeg.alight.coordinates,
            shuttleLeg.board.coordinates,
            `mixed-cdta-transfer-${cdtaIndex}-${shuttleIndex}`,
            cdtaLeg.alight.name,
            shuttleLeg.board.name,
            `Transfer via ${VALIDATED_MIXED_HUB.label}`,
            MIXED_TRANSFER_BUFFER_MINUTES,
          ),
          buildAnalyzedWalkingSegment(
            shuttleLeg.alight.coordinates,
            destination,
            `mixed-cdta-egress-${cdtaIndex}-${shuttleIndex}`,
            shuttleLeg.alight.name,
            'Destination',
            `Walk from ${shuttleLeg.alight.name}`,
          ),
        ]);

        const cdtaRide = buildCdtaRide(cdtaLeg, `mixed-cdta-ride-${cdtaIndex}-${shuttleIndex}`);
        const shuttleRide = buildShuttleRide(shuttleLeg, `mixed-shuttle-ride-${cdtaIndex}-${shuttleIndex}`);
        const transitReplacementBenefit = Math.min(
          24,
          (shuttleRide.segment.durationMinutes + cdtaRide.segment.durationMinutes) * 0.9,
        );

        return finalizeRouteDraft(
          {
            id: `mixed-cdta-shuttle-${cdtaLeg.direction.routeShortName}-${cdtaLeg.direction.directionId}-${route.id.toLowerCase()}-${cdtaIndex}-${shuttleIndex}`,
            modePlan: 'mixed',
            title: 'CDTA + shuttle via Walkover',
            segments: [access.segment, cdtaRide.segment, transfer.segment, shuttleRide.segment, egress.segment],
            riskScore:
              11 +
              access.analysis.risk +
              transfer.analysis.risk +
              egress.analysis.risk +
              cdtaRide.waitFactor.impact +
              shuttleRide.waitFactor.impact +
              MIXED_TRANSFER_RISK +
              (shuttleRide.liveTransit ? 0 : 5) +
              cdtaRide.confidenceFactor.impact -
              transitReplacementBenefit,
            coverageTier,
            reasons: uniqueStrings([
              `Uses CDTA ${cdtaLeg.direction.routeShortName} first, then the ${shuttleLeg.route.label.toLowerCase()}, to reduce outdoor exposure on the Troy-to-campus handoff.`,
              `Transfers via the ${VALIDATED_MIXED_HUB.label.toLowerCase()} corridor and keeps outdoor walking to about ${formatMinutes(
                access.segment.durationMinutes + transfer.segment.durationMinutes + egress.segment.durationMinutes,
              )}.`,
              ...summarizeWalkReasons(access.analysis),
              ...summarizeWalkReasons(transfer.analysis),
              ...summarizeWalkReasons(egress.analysis),
              shuttleRide.liveTransit ? 'Live shuttle data is active for the final leg.' : 'The shuttle leg is using schedule-based timing right now.',
              'CDTA timing is based on static schedule data in this MVP.',
            ]),
            hotspots: dedupeHotspots([
              ...access.analysis.hotspots,
              ...transfer.analysis.hotspots,
              ...egress.analysis.hotspots,
            ]).slice(0, 3),
            safetyFactors: [
              ...access.analysis.safetyFactors,
              ...transfer.analysis.safetyFactors,
              ...egress.analysis.safetyFactors,
              cdtaRide.waitFactor,
              shuttleRide.waitFactor,
              {
                kind: 'transfer',
                label: `${VALIDATED_MIXED_HUB.label} transfer`,
                impact: MIXED_TRANSFER_RISK,
                details: `This option adds one transfer plus about ${formatMinutes(MIXED_TRANSFER_BUFFER_MINUTES)} of handoff time.`,
              },
              cdtaRide.confidenceFactor,
            ],
            liveTransit: shuttleRide.liveTransit,
            fallbackMode: uniqueStrings([
              ...cdtaRide.fallbackMode,
              ...shuttleRide.fallbackMode,
              ...(access.analysis.usedFallbackData || transfer.analysis.usedFallbackData || egress.analysis.usedFallbackData
                ? ['nys-data-fallback']
                : []),
            ]),
            confidenceCap: shuttleRide.liveTransit ? 'medium' : 'low',
          },
          timeContext,
        );
      }),
    ),
  );

  const deduped = new Map<string, RouteOption>();
  [...shuttleFirstCandidates, ...cdtaFirstCandidates]
    .filter((candidate): candidate is RouteOption => Boolean(candidate))
    .sort((left, right) => left.riskScore - right.riskScore || left.durationMinutes - right.durationMinutes)
    .forEach((candidate) => {
      const transitKey = candidate.segments
        .filter((segment) => segment.type === 'transit')
        .map((segment) => `${segment.provider}:${segment.startLabel}:${segment.endLabel}`)
        .join('|');
      const dedupeKey = `${candidate.title}|${transitKey}`;
      const existing = deduped.get(dedupeKey);
      if (!existing || candidate.riskScore < existing.riskScore) {
        deduped.set(dedupeKey, candidate);
      }
    });

  return [...deduped.values()].slice(0, 4);
}

function getTransitContext(routes: RouteOption[]): TransitContext {
  const relevantStops = dedupeStops(
    routes.flatMap((route) =>
      route.segments
        .filter((segment) => segment.type === 'transit')
        .flatMap((segment) => {
          const provider = segment.provider === 'rpi-shuttle' ? 'rpi-shuttle' : 'cdta';
          return [
            {
              id: `${segment.id}-start`,
              name: segment.startLabel,
              coordinates: segment.geometry.coordinates[0] ?? [0, 0],
              provider,
              routeLabel: segment.name,
            },
            {
              id: `${segment.id}-end`,
              name: segment.endLabel,
              coordinates: segment.geometry.coordinates[segment.geometry.coordinates.length - 1] ?? [0, 0],
              provider,
              routeLabel: segment.name,
            },
          ];
        }),
    ),
  );

  const transitSegments = routes.flatMap((route) => route.segments.filter((segment) => segment.type === 'transit'));
  const shuttleSegments = transitSegments.filter((segment) => segment.provider === 'rpi-shuttle');
  const shuttleStatus = shuttleSegments.length
    ? shuttleSegments.some((segment) => segment.live)
      ? 'live'
      : 'schedule'
    : 'unavailable';
  const cdtaStatus = transitSegments.some((segment) => segment.provider === 'cdta') ? 'static' : 'unavailable';

  return {
    shuttleStatus,
    cdtaStatus,
    relevantStops,
  };
}

function buildEscalation(route: RouteOption, timeContext?: string): EscalationRecommendation {
  const lateNight = isLateNight(timeContext);
  if (route.riskLevel === 'extreme' || (lateNight && route.walkingMinutes > 18 && route.modePlan === 'walk')) {
    return {
      level: 'emergency',
      title: 'Safety escalation recommended',
      description:
        'This trip still looks high-exposure. RedRoute recommends contacting Public Safety before making the trip alone.',
      primaryAction: PUBLIC_SAFETY_CONTACTS.emergency,
      secondaryAction: PUBLIC_SAFETY_CONTACTS.emergency911,
    };
  }

  if (route.riskLevel === 'high' || (lateNight && route.walkingMinutes > 12)) {
    return {
      level: 'escort',
      title: 'Escort backup is a good idea',
      description:
        'If you do not feel comfortable with this route, RedRoute recommends requesting a Public Safety escort.',
      primaryAction: PUBLIC_SAFETY_CONTACTS.escort,
      secondaryAction: PUBLIC_SAFETY_CONTACTS.emergency,
    };
  }

  return {
    level: 'none',
    title: 'Normal safety guidance',
    description: 'Use the recommended route and stay aware of your surroundings.',
  };
}

function buildFallbackSummary(recommended: RouteOption, alternatives: RouteOption[], escalation: EscalationRecommendation) {
  const comparison = alternatives[0]
    ? `It scores safer than ${alternatives[0].title.toLowerCase()} while still staying around ${formatMinutes(
        recommended.durationMinutes,
      )}.`
    : `It keeps your total trip around ${formatMinutes(recommended.durationMinutes)}.`;
  const confidenceLine =
    recommended.confidence === 'high'
      ? 'Confidence is high because the underlying route and corridor safety data are strong for this trip.'
      : recommended.confidence === 'medium'
        ? 'Confidence is moderate because part of this recommendation uses schedule-based transit data or corridor fallbacks.'
        : 'Confidence is limited because this trip goes outside the strongest campus corridor coverage.';
  const escalationLine =
    escalation.level === 'none'
      ? ''
      : ` ${escalation.title}: ${escalation.description}`;
  return `${recommended.title} is your current red route because it reduces exposed walking and lowers crash, traffic, and disruption exposure on the strongest-scored corridors. ${comparison} ${confidenceLine}${escalationLine}`.trim();
}

export async function planRedRoute(input: RedRouteRequest): Promise<RedRouteResponse> {
  const origin = input.currentLocation ?? input.origin;
  const destination = input.destination;
  const coverageTier = getCoverageTier(origin, destination);
  const allowedModes = new Set(input.allowedModes && input.allowedModes.length ? input.allowedModes : ['walk', 'shuttle', 'cdta']);

  const canBuildMixed = allowedModes.has('mixed') || (allowedModes.has('shuttle') && allowedModes.has('cdta'));

  const [walkCandidates, shuttleCandidates, cdtaCandidates, rawMixedCandidates] = await Promise.all([
    allowedModes.has('walk') ? buildWalkCandidates(origin, destination, coverageTier) : Promise.resolve([]),
    allowedModes.has('shuttle') ? buildShuttleCandidates(origin, destination, coverageTier, input.timeContext) : Promise.resolve([]),
    allowedModes.has('cdta') ? buildCdtaCandidates(origin, destination, coverageTier, input.timeContext) : Promise.resolve([]),
    canBuildMixed ? buildMixedCandidates(origin, destination, coverageTier, input.timeContext) : Promise.resolve([]),
  ]);

  const mixedCandidates = rawMixedCandidates.filter((candidate) =>
    shouldKeepMixedCandidate(candidate, [...walkCandidates, ...shuttleCandidates, ...cdtaCandidates]),
  );

  const allCandidates = enrichComparativeReasons(
    [...walkCandidates, ...shuttleCandidates, ...cdtaCandidates, ...mixedCandidates]
      .sort((left, right) => left.riskScore - right.riskScore || left.durationMinutes - right.durationMinutes)
      .slice(0, 3),
  );

  if (!allCandidates.length) {
    throw new Error('Unable to generate any route candidates');
  }

  const recommended = allCandidates[0];
  const escalation = buildEscalation(recommended, input.timeContext);
  const transitContext = getTransitContext(allCandidates);
  const fallbackMode = uniqueStrings(allCandidates.flatMap((route) => route.fallbackMode));
  const safetyNotes = [
    'Safety guidance is strongest on campus and the main Troy student corridors.',
    'Crash, traffic, and disruption data are treated as corridor-level priors, not precise sidewalk-by-sidewalk measurements.',
    safetySnapshotMeta.historicalDisruptionAvailable
      ? '511 is used here as historical disruption history, not as a live incident-alert feed.'
      : '511 historical disruption data was unavailable in this snapshot, so scoring falls back to crash and traffic signals only.',
    `NY safety snapshot refreshed ${new Date(safetySnapshotMeta.generatedAt).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })}.`,
  ];

  if (coverageTier === 'tier2') {
    safetyNotes.push('This trip leaves Tier 1 coverage, so RedRoute lowers confidence slightly.');
  }
  if (fallbackMode.includes('cdta-static')) {
    safetyNotes.push('CDTA recommendations currently use GTFS schedule data plus local stop enrichment.');
  }
  if (fallbackMode.includes('shuttle-schedule')) {
    safetyNotes.push('RPI shuttle timing fell back to schedule-based estimates because live vehicle data was not available.');
  }
  if (fallbackMode.includes('nys-data-fallback')) {
    safetyNotes.push('Some local corridors still rely on RedRoute fallback priors where the NY crash data does not expose a reliable street-level marker.');
  }
  if (safetySnapshotMeta.accessibilityAvailable && allCandidates.some((route) => route.safetyFactors.some((factor) => factor.kind === 'pedestrian-infrastructure'))) {
    safetyNotes.push('Confirmed NYSDOT sidewalk and curb-ramp coverage slightly improves scores on supported state-owned corridors when that evidence exists.');
  }

  return {
    generatedAt: new Date().toISOString(),
    origin,
    destination,
    summary: buildFallbackSummary(recommended, allCandidates.slice(1), escalation),
    recommendedRouteId: recommended.id,
    routes: allCandidates,
    safetyContext: {
      coverageTier,
      notes: safetyNotes,
      sources: safetySnapshotMeta.sources,
      snapshotGeneratedAt: safetySnapshotMeta.generatedAt,
    },
    transitContext,
    escalation,
    confidence: minConfidence(allCandidates.map((route) => route.confidence)),
    fallbackMode,
  };
}
