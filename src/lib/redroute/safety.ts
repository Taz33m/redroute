import corridorProfilesData from '@/data/redroute_corridors.json';
import accessibilitySnapshotData from '@/data/nys_accessibility_snapshot.json';
import snapshotData from '@/data/nys_safety_snapshot.json';
import type { RouteHotspot, SafetyFactor } from '@/lib/redroute/types';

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

export type RawMapboxRouteLike = {
  distance: number;
  duration: number;
  geometry: {
    type: 'LineString';
    coordinates: Coordinate[];
  };
  legs?: RawMapboxLeg[];
};

type CorridorProfile = {
  id: string;
  label: string;
  patterns: string[];
  stateRoutes?: string[];
  centroid: Coordinate;
  severity: 'low' | 'moderate' | 'high';
  note: string;
  fallbackRisk: number;
  fallbackCrashScore: number;
  fallbackTrafficScore: number;
  fallbackCombinedScore: number;
};

type SnapshotCorridor = {
  id: string;
  label: string;
  patterns: string[];
  centroid: Coordinate;
  crashScore: number;
  trafficScore: number;
  disruptionScore?: number;
  combinedScore: number;
  severity: 'low' | 'moderate' | 'high';
  crashSource?: 'marker' | 'fallback';
  trafficSource?: 'aadt' | 'fallback';
  disruptionSource?: '511-history' | 'unavailable';
  crashRawCount?: number | null;
  trafficRawValue?: number | null;
  disruptionRawCount?: number | null;
  topEventTypes?: string[];
  notes?: string[];
};

type SafetySnapshot = {
  generatedAt: string;
  sourceWindow?: {
    crashStartDate?: string;
    crashEndDate?: string;
    latestAadtYear?: number;
    disruptionStartDate?: string;
    disruptionEndDate?: string;
  };
  corridors?: SnapshotCorridor[];
};

type AccessibilityCorridor = {
  id: string;
  label: string;
  sidewalkPresent: boolean;
  curbRampPresent: boolean;
  featureCount: number;
  coverageSource: string;
  notes?: string[];
};

type AccessibilitySnapshot = {
  generatedAt: string;
  source?: string;
  corridors?: AccessibilityCorridor[];
};

export interface SafetySnapshotMeta {
  generatedAt: string;
  sourceWindow?: SafetySnapshot['sourceWindow'];
  sources: string[];
  historicalDisruptionAvailable: boolean;
  accessibilityAvailable: boolean;
}

export interface WalkAnalysis {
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

type RuntimeCorridor = CorridorProfile &
  SnapshotCorridor & {
    crashSource: 'marker' | 'fallback';
    trafficSource: 'aadt' | 'fallback';
    disruptionSource: '511-history' | 'unavailable';
    disruptionScore: number;
    disruptionRawCount: number | null;
    topEventTypes: string[];
    notes: string[];
    sidewalkPresent: boolean;
    curbRampPresent: boolean;
    featureCount: number;
    accessibilityNotes: string[];
    accessibilityBonus: number;
  };

const corridorProfiles = corridorProfilesData as CorridorProfile[];
const safetySnapshot = snapshotData as SafetySnapshot;
const accessibilitySnapshot = accessibilitySnapshotData as AccessibilitySnapshot;

function round(value: number) {
  return Math.round(value * 10) / 10;
}

function normalizeText(value = '') {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildFallbackSnapshot(): SafetySnapshot {
  return {
    generatedAt: new Date().toISOString(),
    corridors: corridorProfiles.map((corridor) => ({
      id: corridor.id,
      label: corridor.label,
      patterns: corridor.patterns,
      centroid: corridor.centroid,
      crashScore: corridor.fallbackCrashScore,
      trafficScore: corridor.fallbackTrafficScore,
      combinedScore: corridor.fallbackCombinedScore,
      severity: corridor.severity,
      crashSource: 'fallback',
      trafficSource: 'fallback',
      disruptionScore: 0,
      disruptionSource: 'unavailable',
      disruptionRawCount: null,
      topEventTypes: [],
      notes: [corridor.note],
    })),
  };
}

const runtimeSnapshot = safetySnapshot?.corridors?.length ? safetySnapshot : buildFallbackSnapshot();
const accessibilityByCorridor = new Map(
  (accessibilitySnapshot?.corridors ?? []).map((corridor) => [corridor.id, corridor]),
);
const accessibilityAvailable = (accessibilitySnapshot?.corridors ?? []).some(
  (corridor) => corridor.sidewalkPresent || corridor.curbRampPresent,
);

const runtimeCorridors = corridorProfiles.map((corridor) => {
  const snapshotCorridor = runtimeSnapshot.corridors?.find((entry) => entry.id === corridor.id);
  const accessibilityCorridor = accessibilityByCorridor.get(corridor.id);
  const accessibilityBonus =
    (accessibilityCorridor?.sidewalkPresent ? 1.4 : 0) + (accessibilityCorridor?.curbRampPresent ? 0.9 : 0);

  return {
    ...corridor,
    centroid: snapshotCorridor?.centroid ?? corridor.centroid,
    crashScore: snapshotCorridor?.crashScore ?? corridor.fallbackCrashScore,
    trafficScore: snapshotCorridor?.trafficScore ?? corridor.fallbackTrafficScore,
    combinedScore: snapshotCorridor?.combinedScore ?? corridor.fallbackCombinedScore,
    severity: snapshotCorridor?.severity ?? corridor.severity,
    crashSource: snapshotCorridor?.crashSource ?? 'fallback',
    trafficSource: snapshotCorridor?.trafficSource ?? 'fallback',
    disruptionScore: snapshotCorridor?.disruptionScore ?? 0,
    disruptionSource: snapshotCorridor?.disruptionSource ?? 'unavailable',
    crashRawCount: snapshotCorridor?.crashRawCount ?? null,
    trafficRawValue: snapshotCorridor?.trafficRawValue ?? null,
    disruptionRawCount: snapshotCorridor?.disruptionRawCount ?? null,
    topEventTypes: snapshotCorridor?.topEventTypes ?? [],
    notes: snapshotCorridor?.notes?.length ? snapshotCorridor.notes : [corridor.note],
    sidewalkPresent: accessibilityCorridor?.sidewalkPresent ?? false,
    curbRampPresent: accessibilityCorridor?.curbRampPresent ?? false,
    featureCount: accessibilityCorridor?.featureCount ?? 0,
    accessibilityNotes: accessibilityCorridor?.notes?.length ? accessibilityCorridor.notes : [],
    accessibilityBonus,
  } satisfies RuntimeCorridor;
});

const runtimeCorridorMap = new Map(runtimeCorridors.map((corridor) => [corridor.id, corridor]));

export function getSafetySnapshotMeta(): SafetySnapshotMeta {
  const historicalDisruptionAvailable = Boolean(
    runtimeSnapshot.sourceWindow?.disruptionStartDate && runtimeSnapshot.sourceWindow?.disruptionEndDate,
  );

  return {
    generatedAt: runtimeSnapshot.generatedAt,
    sourceWindow: runtimeSnapshot.sourceWindow,
    sources: [
      'NY Open Data crash history (DMV corridor priors)',
      'NY Open Data traffic volume (NYSDOT AADT)',
      ...(accessibilityAvailable ? ['NY Open Data sidewalks and curb ramps on state-owned corridors'] : []),
      historicalDisruptionAvailable
        ? '511 NY historical disruptions (not live incident alerts)'
        : '511 historical disruption layer unavailable in fallback mode',
      'RedRoute corridor fallback priors where public data is too coarse',
    ],
    historicalDisruptionAvailable,
    accessibilityAvailable,
  };
}

export function matchCorridor(name?: string) {
  if (!name) {
    return null;
  }

  const lower = normalizeText(name);
  for (const corridor of runtimeCorridors) {
    if (corridor.patterns.some((pattern) => lower.includes(normalizeText(pattern)))) {
      return corridor;
    }
  }

  return null;
}

function buildHotspotReason(corridor: RuntimeCorridor) {
  const parts: string[] = [];

  if (corridor.crashSource === 'marker' && corridor.crashScore > 0) {
    parts.push('higher recent pedestrian and bicyclist crash burden');
  } else if (corridor.crashSource === 'fallback') {
    parts.push('crash history is being estimated from the corridor fallback profile');
  }

  if (corridor.trafficSource === 'aadt' && corridor.trafficScore > 0) {
    parts.push('higher NYSDOT traffic-volume stress');
  } else if (corridor.trafficSource === 'fallback') {
    parts.push('traffic stress is using the corridor fallback prior');
  }

  if (corridor.disruptionSource === '511-history' && corridor.disruptionScore > 0) {
    parts.push('more recurring 511 disruption history');
  }

  if (!parts.length) {
    return corridor.note;
  }

  const message =
    parts.length === 1
      ? parts[0]
      : parts.length === 2
        ? `${parts[0]} and ${parts[1]}`
        : `${parts[0]}, ${parts[1]}, and ${parts[2]}`;
  return `${message.charAt(0).toUpperCase() + message.slice(1)} here.`;
}

function hotspotSources(corridor: RuntimeCorridor) {
  const sources: Array<'crash-history' | 'traffic-volume' | 'disruption-history' | 'data-fallback'> = [];
  if (corridor.crashScore > 0) {
    sources.push('crash-history');
  }
  if (corridor.trafficScore > 0) {
    sources.push('traffic-volume');
  }
  if (corridor.disruptionScore > 0) {
    sources.push('disruption-history');
  }
  if (corridor.crashSource === 'fallback' || corridor.trafficSource === 'fallback') {
    sources.push('data-fallback');
  }
  return sources;
}

export function analyzeWalkingRoute(route: RawMapboxRouteLike): WalkAnalysis {
  const totalDistance = route.distance || 1;
  const corridorUsage = new Map<
    string,
    {
      corridor: RuntimeCorridor;
      weight: number;
      crashWeight: number;
      trafficWeight: number;
      disruptionWeight: number;
      accessibilityWeight: number;
      coordinates: Coordinate;
    }
  >();
  const steps = route.legs?.flatMap((leg) => leg.steps ?? []) ?? [];

  let risk = route.distance / 280 + route.duration / 240;

  for (const step of steps) {
    const corridor = matchCorridor(step.name);
    if (!corridor) {
      continue;
    }

    const share = Math.max(0.2, (step.distance ?? 0) / totalDistance);
    const crashWeight = corridor.crashScore * share;
    const trafficWeight = corridor.trafficScore * share;
    const disruptionWeight = corridor.disruptionScore * share;
    const accessibilityWeight = corridor.accessibilityBonus * share;
    const weight = corridor.combinedScore * share;

    risk += weight - accessibilityWeight;

    const coordinates = step.maneuver?.location ?? route.geometry.coordinates[0] ?? corridor.centroid;
    const existing = corridorUsage.get(corridor.id);
    if (existing) {
      existing.weight += weight;
      existing.crashWeight += crashWeight;
      existing.trafficWeight += trafficWeight;
      existing.disruptionWeight += disruptionWeight;
      existing.accessibilityWeight += accessibilityWeight;
    } else {
      corridorUsage.set(corridor.id, {
        corridor,
        weight,
        crashWeight,
        trafficWeight,
        disruptionWeight,
        accessibilityWeight,
        coordinates,
      });
    }
  }

  const rankedUsage = Array.from(corridorUsage.values()).sort((left, right) => right.weight - left.weight);

  const hotspots = rankedUsage.slice(0, 3).map((entry) => ({
    id: entry.corridor.id,
    label: entry.corridor.label,
    reason: buildHotspotReason(entry.corridor),
    coordinates: entry.coordinates,
    severity: entry.corridor.severity,
    sources: hotspotSources(entry.corridor),
  }));

  const safetyFactors: SafetyFactor[] = [
    {
      kind: 'walking-exposure',
      label: 'Walking exposure',
      impact: round(route.distance / 220),
      details: `About ${Math.round(route.duration / 60)} minutes of outdoor travel on this option.`,
    },
  ];

  hotspots.forEach((hotspot) => {
    const corridor = runtimeCorridorMap.get(hotspot.id);
    const usage = corridorUsage.get(hotspot.id);
    if (!corridor || !usage) {
      return;
    }

    if (corridor.crashScore > 0) {
      safetyFactors.push({
        kind: 'crash-history',
        label: `${hotspot.label} crash history`,
        impact: round(usage.crashWeight),
        details:
          corridor.crashSource === 'marker'
            ? `Recent pedestrian and bicyclist crash markers raise the score around ${hotspot.label}.`
            : `Crash scoring around ${hotspot.label} is using the RedRoute fallback corridor prior.`,
      });
    }

    if (corridor.trafficScore > 0) {
      safetyFactors.push({
        kind: 'traffic-volume',
        label: `${hotspot.label} traffic volume`,
        impact: round(usage.trafficWeight),
        details:
          corridor.trafficSource === 'aadt'
            ? `NYSDOT AADT raises the traffic-stress score on ${hotspot.label}.`
            : `Traffic scoring around ${hotspot.label} is using the RedRoute fallback corridor prior.`,
      });
    }

    if (corridor.disruptionScore > 0) {
      safetyFactors.push({
        kind: 'disruption-history',
        label: `${hotspot.label} disruption history`,
        impact: round(usage.disruptionWeight),
        details:
          corridor.topEventTypes.length > 0
            ? `Historical 511 events raise the score around ${hotspot.label}, led by ${corridor.topEventTypes.join(', ')}.`
            : `Historical 511 events raise the score around ${hotspot.label}.`,
      });
    }

    if (usage.accessibilityWeight > 0) {
      safetyFactors.push({
        kind: 'pedestrian-infrastructure',
        label: `${hotspot.label} pedestrian infrastructure`,
        impact: -round(usage.accessibilityWeight),
        details:
          corridor.sidewalkPresent && corridor.curbRampPresent
            ? `Confirmed NYSDOT sidewalks and curb ramps slightly lower the score on ${hotspot.label}.`
            : corridor.sidewalkPresent
              ? `Confirmed NYSDOT sidewalk coverage slightly lowers the score on ${hotspot.label}.`
              : `Confirmed NYSDOT curb-ramp coverage slightly lowers the score on ${hotspot.label}.`,
      });
    }

    if (corridor.crashSource === 'fallback' || corridor.trafficSource === 'fallback') {
      safetyFactors.push({
        kind: 'data-fallback',
        label: `${hotspot.label} fallback coverage`,
        impact: 2,
        details: 'This hotspot still relies partly on RedRoute corridor priors because the public dataset is coarse here.',
      });
    }
  });

  const topTrafficCorridor = rankedUsage
    .slice()
    .sort((left, right) => right.trafficWeight - left.trafficWeight)[0]?.corridor.label;
  const topCrashCorridor = rankedUsage
    .slice()
    .sort((left, right) => right.crashWeight - left.crashWeight)[0]?.corridor.label;
  const topDisruptionCorridor = rankedUsage
    .slice()
    .sort((left, right) => right.disruptionWeight - left.disruptionWeight)[0]?.corridor.label;
  const topAccessibleCorridor = rankedUsage
    .slice()
    .sort((left, right) => right.accessibilityWeight - left.accessibilityWeight)[0]?.corridor.label;

  return {
    risk: Math.max(0, risk),
    hotspots,
    safetyFactors,
    corridorLabels: hotspots.map((hotspot) => hotspot.label),
    usedFallbackData: rankedUsage.some(
      (entry) => entry.corridor.crashSource === 'fallback' || entry.corridor.trafficSource === 'fallback',
    ),
    topTrafficCorridor,
    topCrashCorridor,
    topDisruptionCorridor,
    topAccessibleCorridor,
  };
}
