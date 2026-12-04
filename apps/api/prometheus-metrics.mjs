const latencyBucketsSeconds = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10];

function escapeLabel(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('"', '\\"');
}

function renderLabels(labels) {
  const entries = Object.entries(labels).map(([key, value]) => `${key}="${escapeLabel(value)}"`);
  return entries.length ? `{${entries.join(',')}}` : '';
}

export function createServiceMetrics(service) {
  const httpSeries = new Map();
  let databaseAvailable = 0;

  function observeRequest({ method, route, statusCode, durationSeconds }) {
    if (route === '/metrics') return;
    const labels = { service, method, route, status: String(statusCode) };
    const key = JSON.stringify(labels);
    let series = httpSeries.get(key);
    if (!series) {
      series = { labels, count: 0, sum: 0, buckets: latencyBucketsSeconds.map(() => 0) };
      httpSeries.set(key, series);
    }
    const elapsed = Math.max(0, durationSeconds);
    series.count += 1;
    series.sum += elapsed;
    latencyBucketsSeconds.forEach((bucket, index) => {
      if (elapsed <= bucket) series.buckets[index] += 1;
    });
  }

  function setDatabaseAvailable(value) {
    databaseAvailable = value ? 1 : 0;
  }

  function render() {
    const lines = [
      '# HELP pcworld_http_requests_total Completed HTTP requests by stable route, status, and service.',
      '# TYPE pcworld_http_requests_total counter',
      '# HELP pcworld_http_request_duration_seconds HTTP request duration in seconds.',
      '# TYPE pcworld_http_request_duration_seconds histogram',
      '# HELP pcworld_database_available Whether the service last reached PostgreSQL successfully.',
      '# TYPE pcworld_database_available gauge',
      '# HELP pcworld_process_uptime_seconds Process uptime in seconds.',
      '# TYPE pcworld_process_uptime_seconds gauge',
      '# HELP pcworld_node_heap_used_bytes Node.js heap currently in use.',
      '# TYPE pcworld_node_heap_used_bytes gauge',
    ];
    for (const series of httpSeries.values()) {
      const base = series.labels;
      lines.push(`pcworld_http_requests_total${renderLabels(base)} ${series.count}`);
      latencyBucketsSeconds.forEach((bucket, index) => {
        lines.push(`pcworld_http_request_duration_seconds_bucket${renderLabels({ ...base, le: String(bucket) })} ${series.buckets[index]}`);
      });
      lines.push(`pcworld_http_request_duration_seconds_bucket${renderLabels({ ...base, le: '+Inf' })} ${series.count}`);
      lines.push(`pcworld_http_request_duration_seconds_sum${renderLabels(base)} ${series.sum}`);
      lines.push(`pcworld_http_request_duration_seconds_count${renderLabels(base)} ${series.count}`);
    }
    lines.push(`pcworld_database_available${renderLabels({ service })} ${databaseAvailable}`);
    lines.push(`pcworld_process_uptime_seconds${renderLabels({ service })} ${process.uptime()}`);
    lines.push(`pcworld_node_heap_used_bytes${renderLabels({ service })} ${process.memoryUsage().heapUsed}`);
    return lines.join('\n') + '\n';
  }

  return { observeRequest, render, setDatabaseAvailable };
}

export function registerHttpMetrics(app, metrics) {
  app.addHook('onRequest', async (request) => {
    request.pcworldMetricsStartedAt = performance.now();
  });
  app.addHook('onResponse', async (request, reply) => {
    const path = request.raw.url?.split('?', 1)[0];
    if (path === '/metrics') return;
    const startedAt = request.pcworldMetricsStartedAt;
    if (typeof startedAt !== 'number') return;
    metrics.observeRequest({
      method: request.method,
      route: request.routeOptions?.url ?? '/unmatched',
      statusCode: reply.statusCode,
      durationSeconds: (performance.now() - startedAt) / 1000,
    });
  });
}
