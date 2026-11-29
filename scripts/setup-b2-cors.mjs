#!/usr/bin/env node
/**
 * AirBridge — Zero-Dependency Backblaze B2 CORS Configuration Helper
 *
 * Configures S3-compatible CORS rules (s3_get, s3_put, s3_head, s3_delete) on a
 * Backblaze B2 bucket via the Backblaze B2 Native API (b2_authorize_account +
 * b2_list_buckets + b2_update_bucket).
 *
 * Usage:
 *   npm run airbridge:cors
 *   npm run airbridge:cors -- --key-id=<keyID> --app-key=<appKey> --bucket=<bucketName>
 *
 * Reads credentials from CLI args first, then environment variables, then .env.local / .env:
 *   S3_ACCESS_KEY_ID (or B2_APPLICATION_KEY_ID)
 *   S3_SECRET_ACCESS_KEY (or B2_APPLICATION_KEY)
 *   S3_BUCKET (or B2_BUCKET)
 *
 * Note: The application key must have the `writeBuckets` capability (e.g., Master
 * Application Key or a key created with writeBuckets enabled).
 */

import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1).trim();
    }
    out[key] = val;
  }
  return out;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item.startsWith('--')) continue;
    const eq = item.indexOf('=');
    if (eq > 2) {
      args[item.slice(2, eq)] = item.slice(eq + 1);
    } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
      args[item.slice(2)] = argv[i + 1];
      i += 1;
    } else {
      args[item.slice(2)] = 'true';
    }
  }
  return args;
}

async function main() {
  const cwd = process.cwd();
  const envFallback = {
    ...loadEnvFile(path.join(cwd, '.env')),
    ...loadEnvFile(path.join(cwd, '.env.local')),
  };
  const env = (name) => (process.env[name] || envFallback[name] || '').trim();
  const cli = parseArgs(process.argv.slice(2));

  if (cli.help === 'true') {
    console.log(
      'Usage: npm run airbridge:cors -- --key-id=<keyID> --app-key=<appKey> --bucket=<bucketName>'
    );
    process.exit(0);
  }

  const keyId = cli['key-id'] || env('B2_APPLICATION_KEY_ID') || env('S3_ACCESS_KEY_ID');
  const appKey = cli['app-key'] || env('B2_APPLICATION_KEY') || env('S3_SECRET_ACCESS_KEY');
  const bucketName = cli.bucket || env('B2_BUCKET') || env('S3_BUCKET');
  const allowedOrigin = cli.origin || '*';

  if (!keyId || !appKey || !bucketName) {
    console.error(
      [
        'Missing required Backblaze B2 credentials.',
        'Provide them via .env.local (S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET) or CLI flags:',
        '  npm run airbridge:cors -- --key-id=<keyID> --app-key=<appKey> --bucket=<bucketName>',
      ].join('\n')
    );
    process.exit(1);
  }

  console.log(`1/3 Authorizing with Backblaze B2 API for bucket "${bucketName}"...`);
  const basicAuth = Buffer.from(`${keyId}:${appKey}`).toString('base64');
  const authRes = await fetch('https://api.backblazeb2.com/b2api/v3/b2_authorize_account', {
    method: 'GET',
    headers: { Authorization: `Basic ${basicAuth}` },
  });
  const authData = await authRes.json();
  if (!authRes.ok) {
    console.error('Authorization failed:', authData);
    process.exit(1);
  }

  const accountId = authData.accountId;
  const authToken = authData.authorizationToken;
  const apiUrl = authData.apiInfo?.storageApi?.apiUrl || authData.apiUrl;
  const capabilities = authData.apiInfo?.storageApi?.capabilities || authData.allowed?.capabilities || [];

  if (!apiUrl || !authToken || !accountId) {
    console.error('Unexpected b2_authorize_account response:', authData);
    process.exit(1);
  }

  if (Array.isArray(capabilities) && capabilities.length > 0 && !capabilities.includes('writeBuckets')) {
    console.error(
      [
        'The supplied Backblaze B2 key does not have the "writeBuckets" capability.',
        'Re-run with your Master Application Key (or a key with writeBuckets enabled):',
        `  npm run airbridge:cors -- --key-id=<MASTER_KEY_ID> --app-key=<MASTER_APP_KEY> --bucket=${bucketName}`,
      ].join('\n')
    );
    process.exit(1);
  }

  console.log(`2/3 Looking up bucket ID for "${bucketName}"...`);
  const listRes = await fetch(`${apiUrl}/b2api/v3/b2_list_buckets`, {
    method: 'POST',
    headers: {
      Authorization: authToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ accountId, bucketName }),
  });
  const listData = await listRes.json();
  if (!listRes.ok) {
    console.error('Failed to list buckets:', listData);
    process.exit(1);
  }

  const bucket = Array.isArray(listData.buckets)
    ? listData.buckets.find((b) => b.bucketName === bucketName)
    : null;
  if (!bucket?.bucketId) {
    console.error(`Bucket "${bucketName}" not found under this account.`);
    process.exit(1);
  }

  const corsRules = [
    {
      corsRuleName: 'airbridge-s3-cors',
      allowedOrigins: [allowedOrigin],
      allowedOperations: ['s3_get', 's3_put', 's3_head', 's3_delete'],
      allowedHeaders: ['*'],
      exposeHeaders: ['ETag', 'Content-Length', 'Content-Type'],
      maxAgeSeconds: 3600,
    },
  ];

  console.log(`3/3 Updating CORS rules on bucket "${bucketName}" (${bucket.bucketId})...`);
  const updateRes = await fetch(`${apiUrl}/b2api/v3/b2_update_bucket`, {
    method: 'POST',
    headers: {
      Authorization: authToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      accountId,
      bucketId: bucket.bucketId,
      ifRevisionIs: bucket.revision,
      corsRules,
    }),
  });
  const updateData = await updateRes.json();
  if (!updateRes.ok) {
    console.error('Failed to update bucket CORS rules:', updateData);
    process.exit(1);
  }

  console.log(
    [
      '',
      `✓ Backblaze B2 CORS configured for "${bucketName}"!`,
      `  Allowed Origins:    ${allowedOrigin}`,
      '  Allowed Operations: s3_get, s3_put, s3_head, s3_delete',
      '  Allowed Headers:    *',
      '  Expose Headers:     ETag, Content-Length, Content-Type',
      '  Note: B2 CORS changes may take up to 1–2 minutes to propagate globally.',
    ].join('\n')
  );
}

main().catch((err) => {
  console.error('Unexpected error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
