import {
  generateSixDigitCode,
  randomTokenHex,
  sha256Hex,
  timingSafeEqual,
} from '../cryptoServer.js';
import { getHeader, jsonResponse, parseJsonBody } from '../http.js';
import { checkRateLimit } from '../rateLimit.js';
import { AIRBRIDGE_LIMITS, type EncryptedEnvelope, type PairingTicketRecord } from '../types.js';
import { isValidEnvelope } from '../validation.js';
import { type RouteHandler } from './context.js';

/** One-time 6-digit ECDH pairing between two devices. */
export const handlePairingRoutes: RouteHandler = async ({ req, method, route, kv }) => {
  // ------------------------------------------------------------------------
  // Zero-Knowledge 6-Digit One-Time Pairing (ECDH P-256 Handshake)
  // ------------------------------------------------------------------------
  if (route === '/pair' && method === 'POST') {
    const rl = await checkRateLimit(kv, 'pair_create', req.clientIp, 12, 300);
    if (!rl.allowed) {
      return jsonResponse(
        429,
        { error: 'Too many pairing sessions created. Please wait.' },
        { 'Retry-After': String(rl.retryAfterSeconds) }
      );
    }
    const body = parseJsonBody<{ initiatorPubKeyJwk?: Record<string, unknown> }>(req.bodyText);
    if (!body?.initiatorPubKeyJwk || typeof body.initiatorPubKeyJwk !== 'object') {
      return jsonResponse(400, { error: 'Missing initiator ECDH public key.' });
    }

    const initiatorToken = randomTokenHex(20);
    const initiatorTokenHash = await sha256Hex(initiatorToken);
    const now = Date.now();
    const expiresAt = now + AIRBRIDGE_LIMITS.PAIRING_TTL_SECONDS * 1000;

    let code: string | null = null;
    for (let i = 0; i < 6; i += 1) {
      const candidate = generateSixDigitCode();
      const ticket: PairingTicketRecord = {
        code: candidate,
        initiatorTokenHash,
        initiatorPubKeyJwk: body.initiatorPubKeyJwk,
        status: 'waiting',
        createdAt: now,
        expiresAt,
        attempts: 0,
      };
      const reserved = await kv.setNx(
        `ab:pair:${candidate}`,
        JSON.stringify(ticket),
        AIRBRIDGE_LIMITS.PAIRING_TTL_SECONDS
      );
      if (reserved) {
        code = candidate;
        break;
      }
    }

    if (!code) {
      return jsonResponse(503, { error: 'Could not allocate pairing code. Please retry.' });
    }

    return jsonResponse(201, {
      code,
      displayCode: `${code.slice(0, 3)}-${code.slice(3, 6)}`,
      initiatorToken,
      expiresAt,
    });
  }

  const pairMatch = route.match(/^\/pair\/([0-9-]{6,7})(?:\/(join|approve|consume))?$/);
  if (pairMatch) {
    const code = pairMatch[1].replace(/\D/g, '');
    const action = pairMatch[2] || '';
    if (code.length !== 6) {
      return jsonResponse(400, { error: 'Pairing code must be 6 digits.' });
    }
    const pairKey = `ab:pair:${code}`;

    if (action === '' && method === 'GET') {
      const rl = await checkRateLimit(kv, 'pair_poll', req.clientIp, 90, 60);
      if (!rl.allowed) {
        return jsonResponse(429, { error: 'Pairing poll limit exceeded.' });
      }
      const raw = await kv.get(pairKey);
      if (!raw) {
        return jsonResponse(404, { error: 'Pairing code not found or expired.' });
      }
      const ticket = JSON.parse(raw) as PairingTicketRecord;
      const initToken = getHeader(req, 'x-pair-initiator-token');
      const isInitiator =
        Boolean(initToken) &&
        timingSafeEqual(await sha256Hex(initToken), ticket.initiatorTokenHash);

      if (isInitiator) {
        return jsonResponse(200, {
          code: ticket.code,
          status: ticket.status,
          responderPubKeyJwk: ticket.responderPubKeyJwk,
          expiresAt: ticket.expiresAt,
        });
      }
      return jsonResponse(200, {
        code: ticket.code,
        status: ticket.status,
        initiatorPubKeyJwk: ticket.initiatorPubKeyJwk,
        encryptedSecret: ticket.status === 'ready' ? ticket.encryptedSecret : undefined,
        expiresAt: ticket.expiresAt,
      });
    }

    if (action === 'join' && method === 'POST') {
      const rl = await checkRateLimit(kv, 'pair_join', req.clientIp, 8, 300);
      if (!rl.allowed) {
        return jsonResponse(
          429,
          { error: 'Too many pairing attempts. Please wait a few minutes.' },
          { 'Retry-After': String(rl.retryAfterSeconds) }
        );
      }
      const raw = await kv.get(pairKey);
      if (!raw) {
        return jsonResponse(404, { error: 'Pairing code not found or expired.' });
      }
      const ticket = JSON.parse(raw) as PairingTicketRecord;
      if (ticket.status !== 'waiting') {
        return jsonResponse(409, { error: 'This pairing code has already been claimed.' });
      }
      const body = parseJsonBody<{ responderPubKeyJwk?: Record<string, unknown> }>(req.bodyText);
      if (!body?.responderPubKeyJwk || typeof body.responderPubKeyJwk !== 'object') {
        return jsonResponse(400, { error: 'Missing responder ECDH public key.' });
      }
      ticket.responderPubKeyJwk = body.responderPubKeyJwk;
      ticket.status = 'handshake';
      const ttl = Math.max(10, Math.ceil((ticket.expiresAt - Date.now()) / 1000));
      await kv.set(pairKey, JSON.stringify(ticket), ttl);
      return jsonResponse(200, {
        ok: true,
        status: ticket.status,
        initiatorPubKeyJwk: ticket.initiatorPubKeyJwk,
        expiresAt: ticket.expiresAt,
      });
    }

    if (action === 'approve' && method === 'POST') {
      const initToken = getHeader(req, 'x-pair-initiator-token');
      if (!initToken) {
        return jsonResponse(401, { error: 'Missing initiator token.' });
      }
      const raw = await kv.get(pairKey);
      if (!raw) {
        return jsonResponse(404, { error: 'Pairing session expired.' });
      }
      const ticket = JSON.parse(raw) as PairingTicketRecord;
      if (!timingSafeEqual(await sha256Hex(initToken), ticket.initiatorTokenHash)) {
        return jsonResponse(403, { error: 'Invalid initiator token.' });
      }
      const body = parseJsonBody<{ encryptedSecret?: EncryptedEnvelope }>(req.bodyText);
      if (!isValidEnvelope(body?.encryptedSecret) || !body.encryptedSecret.encrypted) {
        return jsonResponse(400, { error: 'Missing encrypted pairing payload.' });
      }
      ticket.encryptedSecret = body.encryptedSecret;
      ticket.status = 'ready';
      const ttl = Math.max(15, Math.ceil((ticket.expiresAt - Date.now()) / 1000));
      await kv.set(pairKey, JSON.stringify(ticket), ttl);
      return jsonResponse(200, { ok: true, status: 'ready' });
    }

    if (action === 'consume' && method === 'POST') {
      await kv.del(pairKey);
      return jsonResponse(200, { ok: true, consumed: true });
    }
  }

  return null;
};
