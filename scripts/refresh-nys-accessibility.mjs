import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import corridorProfiles from '../src/data/redroute_corridors.json' with { type: 'json' };
import { buildNormalizedAccessibilitySnapshot } from '../src/lib/redroute/accessibility-normalization.js';
import { socrataRequest } from '../src/lib/redroute/socrata.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const outputPath = path.join(repoRoot, 'src/data/nys_accessibility_snapshot.json');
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

async function main() {
  await loadEnv();

  const [sidewalkRows, curbRampRows] = await Promise.all([
    socrataRequest(
      'fjfd-5dtd',
      {
        $select: 'county,road,route,from_desc,to_desc,len_feet',
        $where: "county = 'REN'",
        $limit: 5000,
      },
      buildOptions(),
    ),
    socrataRequest(
      'hmbc-hni2',
      {
        $select: 'county,road,route,lat,lon',
        $where: "county = 'RENSSELAER'",
        $limit: 5000,
      },
      buildOptions(),
    ),
  ]);

  const snapshot = buildNormalizedAccessibilitySnapshot({
    corridorProfiles,
    sidewalkRows,
    curbRampRows,
    generatedAt: new Date().toISOString(),
  });

  await fs.writeFile(outputPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

  console.log(`Wrote NY accessibility snapshot with ${snapshot.corridors.length} corridors to ${outputPath}`);
}

main().catch((error) => {
  console.error('Failed to refresh NY accessibility snapshot:', error);
  process.exitCode = 1;
});
