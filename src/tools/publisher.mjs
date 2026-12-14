/* Offline maintainer command for macOS. Private key stays in ~/.codex-prism/publisher-private.pem (0600). GPL-3.0-only */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDataDirs } from '../config/store.mjs';

const keyPath = () => path.join(ensureDataDirs().root, 'publisher-private.pem');
const pubDest = new URL('../updates/publisher.pub', import.meta.url);

if (process.argv[2] === 'init') {
  const privFile = keyPath();
  let privateKey;
  if (fs.existsSync(privFile)) {
    privateKey = crypto.createPrivateKey(fs.readFileSync(privFile, 'utf8'));
  } else {
    const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    privateKey = pair.privateKey;
    fs.writeFileSync(privFile, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  }
  const publicKey = crypto.createPublicKey(privateKey).export({ format: 'pem', type: 'spki' });
  if (!fs.existsSync(pubDest)) fs.writeFileSync(pubDest, publicKey, { flag: 'wx' });
  if (fs.readFileSync(pubDest, 'utf8').replaceAll('\r\n', '\n') !== publicKey) {
    throw Error('Refusing to replace an existing publisher');
  }
  console.log('Publisher public key verified', crypto.createHash('sha256').update(publicKey).digest('hex').slice(0, 16));
} else if (process.argv[2] === 'pack') {
  const privFile = keyPath();
  if (!fs.existsSync(privFile)) throw Error('Missing publisher private key. Run `npm run update:key` first.');
  const privateKey = crypto.createPrivateKey(fs.readFileSync(privFile, 'utf8'));
  const { pack } = await import('./pack-update.mjs');
  pack(process.argv[3], (data) =>
    crypto.sign('sha256', Buffer.from(data), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64')
  );
} else {
  throw Error('Expected init or pack');
}
