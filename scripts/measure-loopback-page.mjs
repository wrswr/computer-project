const url = process.argv[2];
if (!url) throw new Error('A loopback page URL is required.');

async function measure(label) {
  const started = performance.now();
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), cache: 'no-store' });
  const body = await response.text();
  const elapsedMs = Math.round(performance.now() - started);
  if (!response.ok || !body.includes('PC WORLD')) {
    throw new Error(`${label} page response was invalid (HTTP ${response.status}, ${elapsedMs}ms).`);
  }
  return { status: response.status, elapsedMs };
}

const first = await measure('First host');
const warm = await measure('Warm host');
process.stdout.write(JSON.stringify({ first, warm }) + '\n');
