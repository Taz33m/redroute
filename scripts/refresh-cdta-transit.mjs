import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { buildCdtaRouteSnapshot } from '../src/lib/redroute/transit-normalization.js';
import { socrataRequest } from '../src/lib/redroute/socrata.js';

const execFile = promisify(execFileCallback);

const DEFAULT_GTFS_URL = 'https://www.cdta.org/schedules/google_transit.zip';
const ROUTE_ALLOWLIST = ['87', '286', '289', '802'];

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const outputPath = path.join(repoRoot, 'src/data/cdta_troy_routes.json');
const envPath = path.join(repoRoot, '.env.local');

function parseEnv(raw) {
  return Object.fromEntries(
    raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#') && line.includes('='))
      .map((line) => {
        const separatorIndex = line.indexOf('=');
        return [line.slice(0, separatorIndex), line.slice(separatorIndex + 1)];
      }),
  );
}

async function loadEnv() {
  try {
    const raw = await fs.readFile(envPath, 'utf8');
    const values = parseEnv(raw);
    Object.entries(values).forEach(([key, value]) => {
      if (!process.env[key]) {
        process.env[key] = value;
      }
    });
  } catch {
    // noop
  }
}

function buildOptions() {
  return {
    domain: 'data.ny.gov',
    appToken: process.env.NYS_OPEN_DATA_APP_TOKEN,
    keyId: process.env.SOCRATA_API_KEY_ID,
    keySecret: process.env.SOCRATA_API_KEY_SECRET,
  };
}

async function fetchGtfsFile(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download GTFS feed: ${response.status}`);
  }

  const tempPath = path.join(os.tmpdir(), `cdta-gtfs-${Date.now()}.zip`);
  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(tempPath, buffer);
  return tempPath;
}

async function readZipEntry(zipPath, entryName) {
  const { stdout } = await execFile('unzip', ['-p', zipPath, entryName], {
    maxBuffer: 80 * 1024 * 1024,
  });
  return stdout;
}

async function fetchOpenNyStopEnrichment() {
  return socrataRequest(
    'wgnh-hpq9',
    {
      $select:
        'description,stop_id,latitude,longitude,routes,municipality,nearest_intersection,bikerack,bench,shelter,info_booth,signpost,discontinued',
      $where: "municipality = 'Troy' AND discontinued = 'No'",
      $limit: 5000,
    },
    buildOptions(),
  );
}

async function main() {
  await loadEnv();

  const gtfsUrl = process.env.CDTA_GTFS_URL || DEFAULT_GTFS_URL;
  const zipPath = await fetchGtfsFile(gtfsUrl);

  try {
    const [routes, trips, stops, stopTimes, shapes, stopEnrichmentRows] = await Promise.all([
      readZipEntry(zipPath, 'routes.txt'),
      readZipEntry(zipPath, 'trips.txt'),
      readZipEntry(zipPath, 'stops.txt'),
      readZipEntry(zipPath, 'stop_times.txt'),
      readZipEntry(zipPath, 'shapes.txt'),
      fetchOpenNyStopEnrichment(),
    ]);

    const snapshot = buildCdtaRouteSnapshot({
      gtfsText: {
        routes,
        trips,
        stops,
        stopTimes,
        shapes,
      },
      stopEnrichmentRows,
      generatedAt: new Date().toISOString(),
      source: 'CDTA official GTFS static feed',
      sourceUrl: gtfsUrl,
      routeAllowlist: ROUTE_ALLOWLIST,
    });

    await fs.writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

    console.log(
      `Wrote CDTA snapshot with ${snapshot.routeIds.length} routes and ${snapshot.enrichmentCoverage.matchedStops}/${snapshot.enrichmentCoverage.totalStops} enriched stops to ${outputPath}`,
    );
  } finally {
    await fs.rm(zipPath, { force: true });
  }
}

main().catch((error) => {
  console.error('Failed to refresh CDTA transit snapshot:', error);
  process.exitCode = 1;
});
