function normalizeText(value = '') {
  return value
    .toString()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function routeToken(value = '') {
  const normalized = normalizeText(value);
  const match = normalized.match(/\b(?:ny|us|route)\s*(\d{1,3}[a-z]?)\b/);
  return match?.[1] ?? null;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function matchRowToCorridor(row, corridorProfiles) {
  const text = normalizeText([row.route, row.road, row.from_desc, row.to_desc].filter(Boolean).join(' '));

  const exactPatternMatch = corridorProfiles.find((corridor) =>
    corridor.patterns?.some((pattern) => text.includes(normalizeText(pattern))),
  );
  if (exactPatternMatch) {
    return exactPatternMatch;
  }

  const token = routeToken(row.route ?? '');
  if (!token) {
    return null;
  }

  return (
    corridorProfiles.find((corridor) =>
      corridor.stateRoutes?.some((stateRoute) => String(stateRoute).toLowerCase() === token.toLowerCase()),
    ) ?? null
  );
}

function buildNote(label, rows, featureLabel) {
  const roadNames = unique(rows.map((row) => row.road)).slice(0, 2);
  const routeNames = unique(rows.map((row) => row.route)).slice(0, 2);
  const routePart = routeNames.length ? ` on ${routeNames.join(' / ')}` : '';
  const roadPart = roadNames.length ? ` along ${roadNames.join(' / ')}` : '';
  return `Confirmed ${featureLabel}${routePart}${roadPart} near ${label}.`;
}

export function buildNormalizedAccessibilitySnapshot({
  corridorProfiles,
  sidewalkRows = [],
  curbRampRows = [],
  generatedAt = new Date().toISOString(),
}) {
  const sidewalkMatches = new Map(corridorProfiles.map((corridor) => [corridor.id, []]));
  const curbRampMatches = new Map(corridorProfiles.map((corridor) => [corridor.id, []]));

  sidewalkRows.forEach((row) => {
    const corridor = matchRowToCorridor(row, corridorProfiles);
    if (!corridor) {
      return;
    }
    sidewalkMatches.get(corridor.id)?.push(row);
  });

  curbRampRows.forEach((row) => {
    const corridor = matchRowToCorridor(row, corridorProfiles);
    if (!corridor) {
      return;
    }
    curbRampMatches.get(corridor.id)?.push(row);
  });

  return {
    generatedAt,
    source: 'NY Open Data 4z7z-cyam via fjfd-5dtd sidewalks and hmbc-hni2 curb ramps',
    corridors: corridorProfiles.map((corridor) => {
      const sidewalks = sidewalkMatches.get(corridor.id) ?? [];
      const curbRamps = curbRampMatches.get(corridor.id) ?? [];
      const sidewalkPresent = sidewalks.length > 0;
      const curbRampPresent = curbRamps.length > 0;
      const notes = [];

      if (sidewalkPresent) {
        notes.push(buildNote(corridor.label, sidewalks, 'sidewalk coverage'));
      }
      if (curbRampPresent) {
        notes.push(buildNote(corridor.label, curbRamps, 'curb-ramp coverage'));
      }

      return {
        id: corridor.id,
        label: corridor.label,
        sidewalkPresent,
        curbRampPresent,
        featureCount: sidewalks.length + curbRamps.length,
        coverageSource: sidewalkPresent || curbRampPresent ? 'nysdot-state-owned-highways' : 'none',
        notes,
      };
    }),
  };
}
