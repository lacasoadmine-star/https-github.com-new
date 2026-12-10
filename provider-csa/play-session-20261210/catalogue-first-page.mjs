// Start the public lobby request as soon as the dashboard document is parsed.
// The dashboard imports this same module and applies its existing validation.
export const firstPageAt = Date.now();
export const firstPageResponse = location.pathname === '/' ? fetch('/api/csa/lobby?offset=0&filter=all', {
  credentials: 'omit',
  cache: 'no-cache',
  signal: AbortSignal.timeout(20000)
}) : null;

// The dashboard may still be loading, or the user may navigate away.
firstPageResponse?.catch(() => {});
