const response = await fetch('https://merry-zebra-914.convex.cloud/api/query', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ path: 'privateTools:hertzHealthy', args: {}, format: 'json' }),
  signal: AbortSignal.timeout(30_000),
  cache: 'no-store',
});
if (!response.ok) throw new Error('Hertz health check is unavailable.');
const result = await response.json();
if (result?.status !== 'success' || result.value !== true) {
  throw new Error('Hertz refresh needs attention. Check the local browser refresh task.');
}
console.log('Hertz refresh is healthy.');
