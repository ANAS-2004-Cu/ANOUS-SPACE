import { jsonResponse, normalizeRoute } from './http.js';
import { handleCapsuleRoutes } from './routes/capsules.js';
import { type RouteContext, type RouteHandler } from './routes/context.js';
import { handlePairingRoutes } from './routes/pairing.js';
import { handleRelayRoutes } from './routes/relay.js';
import { handleStreamRoutes } from './routes/streams.js';
import { handleSystemRoutes } from './routes/system.js';
import { getAirBridgeStores } from './storage/index.js';
import { type AirBridgeHttpRequest, type AirBridgeHttpResponse } from './types.js';

declare const process: { env: Record<string, string | undefined> };

const ROUTE_HANDLERS: RouteHandler[] = [
  handleSystemRoutes,
  handleCapsuleRoutes,
  handleRelayRoutes,
  handleStreamRoutes,
  handlePairingRoutes,
];

export async function handleAirBridgeRequest(
  req: AirBridgeHttpRequest
): Promise<AirBridgeHttpResponse> {
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') {
    return { status: 200 };
  }

  const route = normalizeRoute(req.route);
  const { kv, blobs } = getAirBridgeStores();

  try {
    // Serverless instances do not share memory: without real backends transfers silently vanish
    if (process.env.VERCEL && route !== '/health' && (kv.mode === 'memory' || blobs.mode === 'dev-memory')) {
      return jsonResponse(503, {
        error: `AirBridge is not configured on this deployment: ${
          kv.mode === 'memory' ? 'Upstash Redis' : 'S3 storage'
        } environment variables are missing.`,
      });
    }

    const ctx: RouteContext = { req, method, route, kv, blobs };
    for (const handle of ROUTE_HANDLERS) {
      const response = await handle(ctx);
      if (response) return response;
    }

    return jsonResponse(404, {
      error: `Unknown AirBridge endpoint: ${method} ${route}`,
      code: 'AIRBRIDGE_NOT_FOUND',
    });
  } catch (err) {
    console.error('[AirBridge Handler Error]', {
      method,
      route,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return jsonResponse(500, {
      error: err instanceof Error ? err.message : 'Unexpected AirBridge server error.',
      code: 'AIRBRIDGE_HANDLER_ERROR',
    });
  }
}
