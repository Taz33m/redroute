const DEFAULT_DOMAIN = 'data.ny.gov';

function removeEmpty(values) {
  return Object.fromEntries(
    Object.entries(values).filter((entry) => entry[1] !== undefined && entry[1] !== null && entry[1] !== ''),
  );
}

export function createSocrataHeaders(options = {}) {
  const headers = {
    Accept: 'application/json',
  };

  if (options.appToken) {
    headers['X-App-Token'] = options.appToken;
  }

  if (options.keyId && options.keySecret) {
    headers.Authorization = `Basic ${Buffer.from(`${options.keyId}:${options.keySecret}`).toString('base64')}`;
  }

  return headers;
}

export function buildSocrataUrl(datasetId, query = {}, domain = DEFAULT_DOMAIN) {
  const url = new URL(`https://${domain}/resource/${datasetId}.json`);
  Object.entries(removeEmpty(query)).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });
  return url;
}

export async function socrataRequest(datasetId, query = {}, options = {}) {
  const url = buildSocrataUrl(datasetId, query, options.domain);
  const response = await fetch(url, {
    headers: createSocrataHeaders(options),
  });

  if (!response.ok) {
    throw new Error(`Socrata request failed for ${datasetId}: ${response.status}`);
  }

  return response.json();
}
