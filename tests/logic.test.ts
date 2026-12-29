import { describe, expect, it, vi } from 'vitest';
import { calculateWinner } from '../src/features/tic-tac-toe/lib/gameEngine';
import { quotationTotals } from '../src/features/invoice-studio/lib/invoiceModel';
import {
  decryptBytes,
  derivePassphraseKeys,
  encryptBytes,
} from '../src/features/airbridge/lib/crypto';
import { createRelayToken, verifyRelayToken } from '../api/_airbridge/cryptoServer';

// The browser crypto module reads window.crypto.
vi.stubGlobal('window', globalThis);

describe('tic-tac-toe', () => {
  it('finds a completed line', () => {
    expect(calculateWinner(['X', 'X', 'X', null, 'O', 'O', null, null, null])).toBe('X');
    expect(calculateWinner(Array(9).fill(null))).toBeNull();
  });
});

describe('quotation totals', () => {
  const items = [{ id: 'a', name: 'pipe', qty: 2, unit: 'm', price: 50 }];

  it('adds tax only when enabled', () => {
    expect(quotationTotals({ items, vatRate: 14, includeVat: true }).grandTotal).toBeCloseTo(114);
    expect(quotationTotals({ items, vatRate: 14, includeVat: false }).grandTotal).toBe(100);
  });
});

describe('AirBridge encryption', () => {
  it('round-trips bytes with the right passphrase and rejects a wrong one', async () => {
    const data = new TextEncoder().encode('secret payload');
    const salt = new Uint8Array(16).fill(7);
    const { encKey } = await derivePassphraseKeys('correct horse', salt);
    const sealed = await encryptBytes(data, encKey);
    const opened = await decryptBytes(sealed.ciphertext, sealed.ivB64, encKey);
    expect(new Uint8Array(opened)).toEqual(data);

    const wrong = await derivePassphraseKeys('wrong horse', salt);
    await expect(decryptBytes(sealed.ciphertext, sealed.ivB64, wrong.encKey)).rejects.toThrow();
  });
});

describe('relay tokens', () => {
  it('cannot be used for a different operation', async () => {
    const token = await createRelayToken('put', 'cap/key', 10, 60);
    expect(await verifyRelayToken(token, 'put')).toMatchObject({ ok: true });
    expect(await verifyRelayToken(token, 'get')).toMatchObject({ ok: false });
  });
});
