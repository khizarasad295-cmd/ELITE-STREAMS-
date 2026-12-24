/**
 * ELITE STREAMS — Cloudflare Worker with Real Live Product Views & Orders Counter
 * Requires:
 *  - KV Namespace binding named: STATS_KV
 *  - Static Assets binding named: ASSETS
 */

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store'
};

const STATS_KEY = 'product_stats_v1';

async function loadStats(env) {
  if (!env.STATS_KV) return {};
  try {
    const raw = await env.STATS_KV.get(STATS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // CORS preflight
    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      return new Response(null, { status: 204, headers: JSON_HEADERS });
    }

    // GET /api/stats -> returns all real { views, orders }
    if (url.pathname === '/api/stats' && request.method === 'GET') {
      const stats = await loadStats(env);
      return new Response(JSON.stringify({ ok: true, stats }), {
        status: 200,
        headers: JSON_HEADERS
      });
    }

    // POST /api/track -> increments real view or order count
    if (url.pathname === '/api/track' && request.method === 'POST') {
      try {
        const body = await request.json();
        const items = Array.isArray(body.items) ? body.items : [body];
        const stats = await loadStats(env);

        for (const item of items) {
          const id = typeof item.id === 'string' ? item.id.trim().slice(0, 64) : '';
          const type = item.type === 'order' ? 'orders' : item.type === 'view' ? 'views' : '';
          const rawQty = Number(item.qty);
          const qty = Number.isFinite(rawQty) ? Math.min(Math.max(Math.round(rawQty), 1), 20) : 1;

          if (!id || !type || !/^[a-z0-9-]+$/i.test(id)) continue;
          if (!stats[id]) stats[id] = { views: 0, orders: 0 };
          stats[id][type] = (Number(stats[id][type]) || 0) + qty;
        }

        if (env.STATS_KV) {
          await env.STATS_KV.put(STATS_KEY, JSON.stringify(stats));
        }

        return new Response(JSON.stringify({ ok: true, stats }), {
          status: 200,
          headers: JSON_HEADERS
        });
      } catch {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid request' }), {
          status: 400,
          headers: JSON_HEADERS
        });
      }
    }

    // Serve static website files (index.html, images, favicon)
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Assets binding not configured', { status: 500 });
  }
};
