import { CapsuleBundleManifest, EncryptedEnvelope } from '../types';
import { tr } from '../../../shared/i18n';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const PBKDF2_ITERATIONS = 310_000;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function randomBytes(length: number): Uint8Array {
  const buf = new Uint8Array(length);
  window.crypto.getRandomValues(buf);
  return buf;
}

export function generateMasterSecretHex(): string {
  return bytesToHex(randomBytes(32));
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === 'string' ? encoder.encode(input) : input;
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await window.crypto.subtle.digest('SHA-256', copy.buffer);
  return bytesToHex(new Uint8Array(digest));
}

export function normalizeCustomKey(raw: string): string {
  return raw.trim();
}

/**
 * Lookup id of a custom key capsule. The server sees this value, so it is stretched
 * with PBKDF2 to make guessing the passphrase from it expensive.
 */
export async function computeCustomKeyLookupHash(rawKey: string): Promise<string> {
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(normalizeCustomKey(rawKey)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode('airbridge:lookup:v2'),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

/** Lookup id used by capsules created before v2. Safe to delete 30 days after deploy. */
export async function computeLegacyCustomKeyLookupHash(rawKey: string): Promise<string> {
  const normalized = normalizeCustomKey(rawKey);
  return sha256Hex(`airbridge:lookup:v1:${normalized}`);
}

export async function derivePassphraseKeys(
  secret: string,
  saltBytes: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<{ encKey: CryptoKey; proofHash: string }> {
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const saltCopy = new Uint8Array(saltBytes.byteLength);
  saltCopy.set(saltBytes);

  const masterBits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy.buffer,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );

  const hkdfKey = await window.crypto.subtle.importKey('raw', masterBits, 'HKDF', false, [
    'deriveKey',
    'deriveBits',
  ]);

  const encKey = await window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltCopy.buffer,
      info: encoder.encode('airbridge:capsule:enc:v1'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const proofBits = await window.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltCopy.buffer,
      info: encoder.encode('airbridge:capsule:proof:v1'),
    },
    hkdfKey,
    256
  );

  const proofHash = await sha256Hex(new Uint8Array(proofBits));
  return { encKey, proofHash };
}

export async function deriveStreamIdentity(masterSecretHex: string): Promise<{
  streamId: string;
  authToken: string;
  encKey: CryptoKey;
}> {
  const secretBytes = hexToBytes(masterSecretHex);
  const copy = new Uint8Array(secretBytes.byteLength);
  copy.set(secretBytes);

  const hkdfKey = await window.crypto.subtle.importKey('raw', copy.buffer, 'HKDF', false, [
    'deriveKey',
    'deriveBits',
  ]);

  const fixedSalt = encoder.encode('anous-airbridge-stream-v1');

  const idBits = await window.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: fixedSalt,
      info: encoder.encode('airbridge:stream:id'),
    },
    hkdfKey,
    192
  );
  const authBits = await window.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: fixedSalt,
      info: encoder.encode('airbridge:stream:auth'),
    },
    hkdfKey,
    256
  );
  const encKey = await window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: fixedSalt,
      info: encoder.encode('airbridge:stream:enc'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  return {
    streamId: bytesToHex(new Uint8Array(idBits)),
    authToken: bytesToHex(new Uint8Array(authBits)),
    encKey,
  };
}

export async function deriveChannelMasterSecret(
  channelName: string,
  passphrase: string
): Promise<string> {
  const normChannel = channelName.trim().toLowerCase();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(`airbridge:channel:v1:${normChannel}`),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function encryptBytes(
  plainBytes: Uint8Array,
  key: CryptoKey
): Promise<{ ciphertext: Uint8Array; ivB64: string }> {
  const iv = randomBytes(12);
  const ivCopy = new Uint8Array(12);
  ivCopy.set(iv);

  const dataCopy = new Uint8Array(plainBytes.byteLength);
  dataCopy.set(plainBytes);

  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivCopy },
    key,
    dataCopy.buffer
  );
  return {
    ciphertext: new Uint8Array(encryptedBuf),
    ivB64: bytesToBase64(iv),
  };
}

export async function decryptBytes(
  cipherBytes: Uint8Array,
  ivB64: string,
  key: CryptoKey
): Promise<Uint8Array> {
  const iv = base64ToBytes(ivB64);
  const ivCopy = new Uint8Array(iv.byteLength);
  ivCopy.set(iv);

  const dataCopy = new Uint8Array(cipherBytes.byteLength);
  dataCopy.set(cipherBytes);

  const plainBuf = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivCopy },
    key,
    dataCopy.buffer
  );
  return new Uint8Array(plainBuf);
}

export async function encryptJsonEnvelope(
  data: unknown,
  key: CryptoKey
): Promise<EncryptedEnvelope> {
  const plainBytes = encoder.encode(JSON.stringify(data));
  const { ciphertext, ivB64 } = await encryptBytes(plainBytes, key);
  return {
    encrypted: true,
    ciphertextB64: bytesToBase64(ciphertext),
    ivB64,
  };
}

export async function decryptJsonEnvelope<T>(
  envelope: EncryptedEnvelope,
  key: CryptoKey
): Promise<T> {
  if (!envelope.encrypted || !envelope.ivB64) {
    throw new Error(tr('Envelope is not encrypted.', 'المغلف غير مشفّر.'));
  }
  const cipherBytes = base64ToBytes(envelope.ciphertextB64);
  const plainBytes = await decryptBytes(cipherBytes, envelope.ivB64, key);
  return JSON.parse(decoder.decode(plainBytes)) as T;
}

export function encodePlainEnvelope(manifest: CapsuleBundleManifest): EncryptedEnvelope {
  const bytes = encoder.encode(JSON.stringify(manifest));
  return {
    encrypted: false,
    ciphertextB64: bytesToBase64(bytes),
  };
}

export function decodePlainEnvelope<T>(envelope: EncryptedEnvelope): T {
  const bytes = base64ToBytes(envelope.ciphertextB64);
  return JSON.parse(decoder.decode(bytes)) as T;
}

// ============================================================================
// Zero-Knowledge ECDH P-256 Device Pairing Helpers
// ============================================================================
export async function generateEcdhKeyPair(): Promise<{
  keyPair: CryptoKeyPair;
  publicJwk: JsonWebKey;
}> {
  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const publicJwk = await window.crypto.subtle.exportKey('jwk', keyPair.publicKey);
  return { keyPair, publicJwk };
}

export async function deriveEcdhPairingKey(
  localPrivateKey: CryptoKey,
  remotePublicJwk: JsonWebKey,
  pairingCode: string
): Promise<{ aesKey: CryptoKey; verificationCode: string }> {
  const remotePub = await window.crypto.subtle.importKey(
    'jwk',
    remotePublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const sharedBits = await window.crypto.subtle.deriveBits(
    { name: 'ECDH', public: remotePub },
    localPrivateKey,
    256
  );

  const hkdfKey = await window.crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, [
    'deriveKey',
    'deriveBits',
  ]);

  const salt = encoder.encode(`airbridge:pair:v1:${pairingCode}`);

  const aesKey = await window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: encoder.encode('airbridge:pair:aes'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  const sasBits = await window.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: encoder.encode('airbridge:pair:sas'),
    },
    hkdfKey,
    32
  );
  const verificationCode = bytesToHex(new Uint8Array(sasBits)).slice(0, 4).toUpperCase();

  return { aesKey, verificationCode };
}

export function detectDeviceLabel(): string {
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Web Device';
}
