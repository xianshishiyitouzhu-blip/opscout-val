/**
 * Optional public `valorant-api.com` metadata client (zero API key required).
 * Falls back gracefully when OFFLINE=1 or when running without external network access.
 */

export async function fetchPublicValorantCatalog({ fetchImpl = fetch, timeoutMs = 6000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const [mapsRes, agentsRes] = await Promise.all([
      fetchImpl('https://valorant-api.com/v1/maps', {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'OpScout-VAL/1.0' },
      }),
      fetchImpl('https://valorant-api.com/v1/agents?isPlayableCharacter=true', {
        signal: controller.signal,
        headers: { Accept: 'application/json', 'User-Agent': 'OpScout-VAL/1.0' },
      }),
    ]);
    if (!mapsRes.ok || !agentsRes.ok) {
      throw new Error(`valorant-api HTTP ${mapsRes.status}/${agentsRes.status}`);
    }
    const mapsJson = await mapsRes.json();
    const agentsJson = await agentsRes.json();
    return {
      source: 'valorant-api.com',
      mapCount: Array.isArray(mapsJson.data) ? mapsJson.data.length : 0,
      agentCount: Array.isArray(agentsJson.data) ? agentsJson.data.length : 0,
      maps: (mapsJson.data || []).map((m) => ({
        name: m.displayName,
        callouts: Array.isArray(m.callouts) ? m.callouts.length : 0,
      })),
    };
  } finally {
    clearTimeout(timer);
  }
}
