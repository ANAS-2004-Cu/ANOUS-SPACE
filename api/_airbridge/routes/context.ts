import { type AirBridgeBlobStore, type AirBridgeKvStore } from '../storage/index.js';
import { type AirBridgeHttpRequest, type AirBridgeHttpResponse } from '../types.js';

export interface RouteContext {
  req: AirBridgeHttpRequest;
  /** Upper-cased HTTP method. */
  method: string;
  /** Path below /api/airbridge, without query string or trailing slash. */
  route: string;
  kv: AirBridgeKvStore;
  blobs: AirBridgeBlobStore;
}

/** Returns null when the request is not one of the handler's routes. */
export type RouteHandler = (ctx: RouteContext) => Promise<AirBridgeHttpResponse | null>;
