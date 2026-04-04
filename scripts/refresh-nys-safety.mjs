import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildNormalizedSafetySnapshot } from '../src/lib/redroute/safety-normalization.js';
import { socrataRequest } from '../src/lib/redroute/socrata.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const corridorPath = path.join(repoRoot, 'src/data/redroute_corridors.json');
const outputPath = path.join(repoRoot, 'src/data/nys_safety_snapshot.json');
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

function isoDateYearsAgo(years) {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  date.setHours(0, 0, 0, 0);
  return date.toISOString().slice(0, 10);
}

function isoTimestampMonthsAgo(months) {
  const date = new Date();
  date.setMonth(date.getMonth() - months);
  date.setHours(0, 0, 0, 0);
  return date.toISOString().replace('Z', '');
}

async function main() {
  await loadEnv();

  const corridorProfiles = JSON.parse(await fs.readFile(corridorPath, 'utf8'));
  const options = buildOptions();
  const crashStartDate = isoDateYearsAgo(3);
  const crashEndDate = new Date().toISOString();
  const crashStartYear = new Date(crashStartDate).getUTCFullYear();
  const disruptionStartDate = isoTimestampMonthsAgo(36);
  const disruptionEndDate = new Date().toISOString().replace('Z', '');

  const [crashCases, severityRows, aadtRows, disruptionRows] = await Promise.all([
    socrataRequest(
      'e8ky-4vqe',
      {
        $select:
          'date,event_descriptor,pedestrian_bicyclist_action,dot_reference_marker_location,county_name,municipality',
        $where: [
          "county_name = 'RENSSELAER'",
          "municipality = 'TROY'",
          `date >= '${crashStartDate}'`,
          "(event_descriptor = 'Pedestrian, Collision With' OR event_descriptor = 'Bicyclist, Collision With')",
        ].join(' AND '),
        $limit: 5000,
      },
      options,
    ),
    socrataRequest(
      'ir4y-sesj',
      {
        $select: 'injury_severity,count(*) as total',
        $where: [
          `year >= '${crashStartYear}'`,
          "(" +
            [
              "role_type = 'Pedestrian'",
              "role_type = 'Bicyclist (operator)'",
              "role_type = 'Bicyclist (passenger)'",
              "role_type = 'Other Pedestrians (occupants of transport device used as equipment, occupant in a building)'",
            ].join(' OR ') +
            ")",
        ].join(' AND '),
        $group: 'injury_severity',
        $limit: 100,
      },
      options,
    ),
    socrataRequest(
      '6amx-2pbv',
      {
        $select:
          'aadt_year,station_id,county,municipality,state_route,road_name,beginning_description,ending_description,length,count,fc,bridge',
        $where: "county = 'Rensselaer' AND municipality = 'Troy'",
        $limit: 5000,
      },
      options,
    ),
    socrataRequest(
      'ah74-pg4w',
      {
        $select:
          'facility_name,event_type,event_description,direction,city,county,state,latitude,longitude,create_time,close_time',
        $where: [
          "state = 'NY'",
          "county = 'Rensselaer'",
          `create_time >= '${disruptionStartDate}'`,
          'latitude >= 42.70',
          'latitude <= 42.76',
          'longitude >= -73.71',
          'longitude <= -73.64',
        ].join(' AND '),
        $limit: 5000,
      },
      options,
    ),
  ]);

  const snapshot = buildNormalizedSafetySnapshot({
    corridorProfiles,
    crashCases,
    severityRows,
    aadtRows,
    disruptionRows,
    generatedAt: new Date().toISOString(),
    crashStartDate,
    crashEndDate,
    disruptionStartDate,
    disruptionEndDate,
  });

  await fs.writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

  console.log(`Wrote NY safety snapshot with ${snapshot.corridors.length} corridors to ${outputPath}`);
}

main().catch((error) => {
  console.error('Failed to refresh NY safety snapshot:', error);
  process.exitCode = 1;
});
