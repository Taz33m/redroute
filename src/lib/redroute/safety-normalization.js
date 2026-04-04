function roundScore(value) {
  return Math.round(value * 10) / 10;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function haversineMeters(a, b) {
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

export function normalizeText(value = '') {
  return value
    .toString()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMarkerRoute(marker = '') {
  const trimmed = marker.trim();
  if (!trimmed) {
    return null;
  }

  const token = trimmed.split(/\s+/)[0] ?? '';
  const numericPrefix = token.match(/^\d+/)?.[0];
  return numericPrefix || token || null;
}

export function buildCrashSeveritySummary(rows) {
  const severityWeights = {
    Uninjured: 0,
    Minor: 1,
    Moderate: 1.8,
    Severe: 2.8,
    'Injured with Unkn Severity': 1.3,
    Killed: 4.5,
  };

  const normalizedRows = rows.map((row) => ({
    severity: row.injury_severity ?? 'Uninjured',
    count: Number.parseInt(row.total ?? row.count ?? '0', 10) || 0,
  }));

  const total = normalizedRows.reduce((sum, row) => sum + row.count, 0);
  const weighted = normalizedRows.reduce(
    (sum, row) => sum + row.count * (severityWeights[row.severity] ?? 0.8),
    0,
  );

  const killed = normalizedRows.find((row) => row.severity === 'Killed')?.count ?? 0;
  const severe = normalizedRows.find((row) => row.severity === 'Severe')?.count ?? 0;
  const multiplier = total ? clamp(weighted / total, 0.8, 2.6) : 1.1;

  return {
    totalRelevantPeople: total,
    severityMultiplier: roundScore(multiplier),
    fatalShare: total ? roundScore(killed / total) : 0,
    severeShare: total ? roundScore(severe / total) : 0,
  };
}

function parseCoordinate(row) {
  const latitude = Number.parseFloat(row.latitude ?? row.lat ?? '');
  const longitude = Number.parseFloat(row.longitude ?? row.lng ?? '');
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return [longitude, latitude];
}

function routeTokenFromText(value = '') {
  const normalized = normalizeText(value);
  const routeMatch = normalized.match(/\b(?:ny|route)\s*(\d{1,3})\b/);
  if (routeMatch) {
    return routeMatch[1];
  }

  const interstateMatch = normalized.match(/\bi\s*(\d{1,3})\b/);
  if (interstateMatch) {
    return interstateMatch[1];
  }

  return null;
}

function bestTextCorridorMatch(text, corridorProfiles) {
  let bestMatch = null;
  let bestPatternLength = 0;

  for (const corridor of corridorProfiles) {
    for (const pattern of corridor.patterns ?? []) {
      const normalizedPattern = normalizeText(pattern);
      if (normalizedPattern && text.includes(normalizedPattern) && normalizedPattern.length > bestPatternLength) {
        bestMatch = corridor;
        bestPatternLength = normalizedPattern.length;
      }
    }
  }

  if (bestMatch) {
    return bestMatch;
  }

  const routeToken = routeTokenFromText(text);
  if (!routeToken) {
    return null;
  }

  return corridorProfiles.find((corridor) => corridor.stateRoutes?.some((stateRoute) => String(stateRoute) === routeToken)) ?? null;
}

function matchDisruptionRowToCorridor(row, corridorProfiles) {
  const text = normalizeText(
    [row.facility_name, row.event_type, row.event_description, row.direction, row.city]
      .filter(Boolean)
      .join(' '),
  );

  const textMatch = bestTextCorridorMatch(text, corridorProfiles);
  if (textMatch) {
    return textMatch;
  }

  const coordinate = parseCoordinate(row);
  if (!coordinate) {
    return null;
  }

  const nearest = corridorProfiles
    .map((corridor) => ({
      corridor,
      distance: haversineMeters(coordinate, corridor.centroid),
    }))
    .sort((left, right) => left.distance - right.distance)[0];

  return nearest && nearest.distance <= 1500 ? nearest.corridor : null;
}

function disruptionWeight(eventType = '') {
  const normalized = normalizeText(eventType);

  if (normalized.includes('crash') || normalized.includes('accident')) {
    return 1.15;
  }
  if (normalized.includes('disabled vehicle') || normalized.includes('incident')) {
    return 0.95;
  }
  if (
    normalized.includes('roadwork') ||
    normalized.includes('construction') ||
    normalized.includes('bridge work') ||
    normalized.includes('bridge repair') ||
    normalized.includes('emergency repair')
  ) {
    return 0.75;
  }
  if (
    normalized.includes('bridge inspection') ||
    normalized.includes('street sweeping') ||
    normalized.includes('line striping') ||
    normalized.includes('mowing') ||
    normalized.includes('parade')
  ) {
    return 0.35;
  }

  return 0.5;
}

function buildTopEventTypes(typeMap) {
  return Array.from(typeMap.entries())
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([type]) => type);
}

export function matchAadtRowsToCorridor(rows, corridor) {
  return rows.filter((row) => {
    const roadName = normalizeText(row.road_name ?? '');
    const begin = normalizeText(row.beginning_description ?? '');
    const end = normalizeText(row.ending_description ?? '');
    const route = normalizeText(row.state_route ?? '');

    if (roadName && corridor.patterns.some((pattern) => roadName.includes(normalizeText(pattern)))) {
      return true;
    }

    if (!roadName && corridor.stateRoutes?.length) {
      return corridor.stateRoutes.some((stateRoute) => route === normalizeText(stateRoute));
    }

    return corridor.patterns.some((pattern) => {
      const normalizedPattern = normalizeText(pattern);
      return begin.includes(normalizedPattern) || end.includes(normalizedPattern);
    });
  });
}

function buildWeightedAadt(matches) {
  const weighted = matches.reduce((sum, row) => {
    const count = Number.parseFloat(row.count ?? '0') || 0;
    const length = Number.parseFloat(row.length ?? '1') || 1;
    return sum + count * length;
  }, 0);
  const totalLength = matches.reduce((sum, row) => sum + (Number.parseFloat(row.length ?? '1') || 1), 0);
  return totalLength ? weighted / totalLength : 0;
}

export function buildNormalizedSafetySnapshot({
  corridorProfiles,
  crashCases,
  severityRows,
  aadtRows,
  disruptionRows = [],
  generatedAt = new Date().toISOString(),
  crashStartDate,
  crashEndDate,
  disruptionStartDate,
  disruptionEndDate,
}) {
  const severitySummary = buildCrashSeveritySummary(severityRows);
  const latestAadtYear = aadtRows.reduce((max, row) => {
    const year = Number.parseInt(row.aadt_year ?? '0', 10) || 0;
    return Math.max(max, year);
  }, 0);
  const currentAadtRows = aadtRows.filter((row) => (Number.parseInt(row.aadt_year ?? '0', 10) || 0) === latestAadtYear);

  const markerCounts = new Map();
  for (const row of crashCases) {
    const route = parseMarkerRoute(row.dot_reference_marker_location ?? '');
    if (!route) {
      continue;
    }
    markerCounts.set(route, (markerCounts.get(route) ?? 0) + 1);
  }

  const weightedTrafficByCorridor = new Map();
  for (const corridor of corridorProfiles) {
    weightedTrafficByCorridor.set(corridor.id, buildWeightedAadt(matchAadtRowsToCorridor(currentAadtRows, corridor)));
  }

  const disruptionByCorridor = new Map(
    corridorProfiles.map((corridor) => [
      corridor.id,
      {
        weighted: 0,
        rawCount: 0,
        topEventTypes: new Map(),
      },
    ]),
  );

  for (const row of disruptionRows) {
    const corridor = matchDisruptionRowToCorridor(row, corridorProfiles);
    if (!corridor) {
      continue;
    }

    const entry = disruptionByCorridor.get(corridor.id);
    if (!entry) {
      continue;
    }

    const weight = disruptionWeight(row.event_type ?? '');
    const eventType = row.event_type ?? 'incident';
    entry.weighted += weight;
    entry.rawCount += 1;
    entry.topEventTypes.set(eventType, (entry.topEventTypes.get(eventType) ?? 0) + 1);
  }

  const maxTraffic = Math.max(...weightedTrafficByCorridor.values(), 1);
  const crashCountsByCorridor = new Map();
  for (const corridor of corridorProfiles) {
    if (!corridor.stateRoutes?.length) {
      crashCountsByCorridor.set(corridor.id, null);
      continue;
    }
    const total = corridor.stateRoutes.reduce((sum, route) => sum + (markerCounts.get(String(route)) ?? 0), 0);
    crashCountsByCorridor.set(corridor.id, total);
  }

  const maxCrashCount = Math.max(
    1,
    ...Array.from(crashCountsByCorridor.values()).filter((value) => typeof value === 'number'),
  );
  const maxDisruptionWeight = Math.max(
    1,
    ...Array.from(disruptionByCorridor.values()).map((entry) => entry.weighted),
  );
  const disruptionHistoryAvailable = Array.isArray(disruptionRows);

  return {
    generatedAt,
    sourceWindow: {
      crashStartDate,
      crashEndDate,
      latestAadtYear,
      disruptionStartDate,
      disruptionEndDate,
    },
    corridors: corridorProfiles.map((corridor) => {
      const trafficMatches = matchAadtRowsToCorridor(currentAadtRows, corridor);
      const weightedTraffic = weightedTrafficByCorridor.get(corridor.id) ?? 0;
      const trafficFromData = trafficMatches.length > 0;
      const trafficScore = trafficFromData
        ? roundScore(clamp((weightedTraffic / maxTraffic) * 18, 0, 18))
        : corridor.fallbackTrafficScore;

      const crashCount = crashCountsByCorridor.get(corridor.id);
      const crashFromMarkers = typeof crashCount === 'number';
      const crashScore = crashFromMarkers
        ? roundScore(clamp((crashCount / maxCrashCount) * 12 * severitySummary.severityMultiplier, 0, 18))
        : corridor.fallbackCrashScore;

      const disruptionEntry = disruptionByCorridor.get(corridor.id) ?? {
        weighted: 0,
        rawCount: 0,
        topEventTypes: new Map(),
      };
      const disruptionScore = disruptionHistoryAvailable
        ? roundScore(clamp((disruptionEntry.weighted / maxDisruptionWeight) * 10, 0, 10))
        : 0;
      const topEventTypes = buildTopEventTypes(disruptionEntry.topEventTypes);

      const combinedScore = roundScore(
        trafficFromData || crashFromMarkers || disruptionScore > 0
          ? clamp(crashScore + trafficScore + disruptionScore, 0, 100)
          : corridor.fallbackCombinedScore,
      );

      const notes = [];
      if (trafficFromData) {
        notes.push(
          `NYSDOT AADT ${latestAadtYear} weighted average is about ${Math.round(weightedTraffic).toLocaleString()} vehicles per day on matched Troy segments.`,
        );
      } else {
        notes.push('Traffic score fell back to the RedRoute corridor prior because no direct Troy AADT segment matched this corridor.');
      }

      if (crashFromMarkers) {
        if (crashCount === 0) {
          notes.push('No route-linked pedestrian or bicyclist crash markers were found in the current DMV case window.');
        } else {
          notes.push(
            `DMV case data mapped ${crashCount} pedestrian or bicyclist route-marker incidents in the current crash window.`,
          );
        }
      } else {
        notes.push('Crash score fell back to the RedRoute corridor prior because DMV crash data is too coarse on this local corridor.');
      }

      if (disruptionHistoryAvailable) {
        if (disruptionEntry.rawCount > 0) {
          notes.push(
            `Historical 511 events matched ${disruptionEntry.rawCount} Troy-area disruptions on this corridor, led by ${topEventTypes.join(', ')}.`,
          );
        } else {
          notes.push('No historical 511 disruptions were matched to this corridor in the current event window.');
        }
      } else {
        notes.push('511 historical disruption data was unavailable when this snapshot was built.');
      }

      return {
        id: corridor.id,
        label: corridor.label,
        patterns: corridor.patterns,
        centroid: corridor.centroid,
        crashScore,
        trafficScore,
        disruptionScore,
        combinedScore,
        severity: combinedScore >= 22 ? 'high' : combinedScore >= 12 ? 'moderate' : 'low',
        crashSource: crashFromMarkers ? 'marker' : 'fallback',
        trafficSource: trafficFromData ? 'aadt' : 'fallback',
        disruptionSource: disruptionHistoryAvailable ? '511-history' : 'unavailable',
        crashRawCount: crashFromMarkers ? crashCount : null,
        trafficRawValue: trafficFromData ? roundScore(weightedTraffic) : null,
        disruptionRawCount: disruptionHistoryAvailable ? disruptionEntry.rawCount : null,
        topEventTypes,
        notes,
      };
    }),
  };
}
