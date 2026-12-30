import { handleGameRequest } from './_game/handler.js';

interface ApiRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): { json(payload: unknown): void };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const header = (name: string) => [req.headers?.[name]].flat()[0]?.split(',')[0]?.trim();
  const ip = header('x-real-ip') || header('x-forwarded-for') || 'unknown';
  const result = await handleGameRequest(req.method ?? 'GET', req.body, ip);
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
