#!/usr/bin/env node
// Versioned authenticated encryption for Medora HMS backups (AES-256-GCM + scrypt).
// Format v2: magic line, base64 salt line, base64 IV line, ciphertext bytes, 16-byte GCM tag.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const MAGIC = 'MEDORA-HMS-BACKUP-V2';
const AAD = Buffer.from('medora-hms:backup:v2', 'utf8');
const TAG_BYTES = 16;
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

export function readKeyMaterial(keyPath) {
  let stat;
  try {
    stat = fs.statSync(keyPath);
  } catch {
    throw new Error('Encryption key file not found');
  }
  if (!stat.isFile()) throw new Error('Encryption key path is not a regular file');
  const material = fs.readFileSync(keyPath, 'utf8').trim();
  if (material.length < 32) throw new Error('Encryption key material must be at least 32 characters');
  if (new Set(material).size < 8 || /^(.)\1+$/.test(material)) {
    throw new Error('Encryption key material is too weak or repetitive');
  }
  for (let unit = 1; unit <= Math.min(16, Math.floor(material.length / 2)); unit += 1) {
    if (material.length % unit === 0 && material.slice(0, unit).repeat(material.length / unit) === material) {
      throw new Error('Encryption key material is too weak or repetitive');
    }
  }
  return material;
}

function deriveKey(material, salt) {
  return crypto.scryptSync(material, salt, 32, SCRYPT_OPTIONS);
}

export async function encryptFile(inputPath, outputPath, keyPath) {
  const material = readKeyMaterial(keyPath);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(material, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(AAD);
  const tempOut = `${outputPath}.tmp-${process.pid}`;
  let headerBytes = 0;
  try {
    const header = `${MAGIC}\n${salt.toString('base64')}\n${iv.toString('base64')}\n`;
    headerBytes = Buffer.byteLength(header, 'utf8');
    const writer = fs.createWriteStream(tempOut, { mode: 0o600, flags: 'wx' });
    writer.write(header, 'utf8');
    await pipeline(fs.createReadStream(inputPath), cipher, writer);
    const tag = cipher.getAuthTag();
    if (tag.length !== TAG_BYTES) throw new Error('Unexpected authentication tag length');
    fs.appendFileSync(tempOut, tag);
    fs.chmodSync(tempOut, 0o600);
    if (fs.statSync(tempOut).size <= headerBytes + TAG_BYTES) throw new Error('Encrypted output is unexpectedly empty');
    fs.renameSync(tempOut, outputPath);
  } catch (error) {
    try { fs.rmSync(tempOut, { force: true }); } catch { /* ignore */ }
    throw error;
  }
}

function openPayload(inputPath) {
  const fd = fs.openSync(inputPath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    // Read header lines byte-by-byte up to a reasonable bound.
    const chunks = [];
    const byte = Buffer.alloc(1);
    let line = '';
    let offset = 0;
    for (let lines = 0; lines < 3; lines += 1) {
      line = '';
      while (offset < stat.size) {
        const read = fs.readSync(fd, byte, 0, 1, offset);
        if (read !== 1) break;
        offset += 1;
        const ch = byte.toString('utf8');
        if (ch === '\n') break;
        line += ch;
        if (line.length > 256) throw new Error('Malformed backup header');
      }
      if (offset >= stat.size && line.length === 0) throw new Error('Truncated backup header');
      chunks.push(line);
    }
    if (chunks[0] !== MAGIC) throw new Error('Unsupported or unauthenticated backup format');
    const salt = Buffer.from(chunks[1], 'base64');
    const iv = Buffer.from(chunks[2], 'base64');
    if (salt.length !== 16 || iv.length !== 12) throw new Error('Malformed backup encryption header');
    const headerBytes = offset;
    if (stat.size < headerBytes + TAG_BYTES) throw new Error('Truncated backup payload');
    return { headerBytes, salt, iv, fileSize: stat.size };
  } finally {
    fs.closeSync(fd);
  }
}

async function decryptPipeline(inputPath, keyPath, output, requireKey = true) {
  const { headerBytes, salt, iv, fileSize } = openPayload(inputPath);
  const material = keyPath ? readKeyMaterial(keyPath) : null;
  if (requireKey && !material) throw new Error('Encryption key is required');
  const key = deriveKey(material, salt);
  const fd = fs.openSync(inputPath, 'r');
  let tag;
  try {
    tag = Buffer.alloc(TAG_BYTES);
    fs.readSync(fd, tag, 0, TAG_BYTES, fileSize - TAG_BYTES);
  } finally {
    fs.closeSync(fd);
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(AAD);
  decipher.setAuthTag(tag);
  const ciphertextStart = headerBytes;
  const ciphertextEnd = fileSize - TAG_BYTES - 1;
  const source = ciphertextEnd >= ciphertextStart
    ? fs.createReadStream(inputPath, { start: ciphertextStart, end: ciphertextEnd })
    : Readable.from([]);
  await pipeline(source, decipher, output);
}

export async function decryptFile(inputPath, outputPath, keyPath) {
  const tempOut = `${outputPath}.tmp-${process.pid}`;
  try {
    const writer = fs.createWriteStream(tempOut, { mode: 0o600, flags: 'wx' });
    await decryptPipeline(inputPath, keyPath, writer);
    fs.chmodSync(tempOut, 0o600);
    fs.renameSync(tempOut, outputPath);
  } catch (error) {
    try { fs.rmSync(tempOut, { force: true }); } catch { /* ignore */ }
    const err = new Error(`Backup decryption/authentication failed: ${error instanceof Error ? error.message : 'invalid key or corrupted file'}`);
    err.cause = error;
    throw err;
  }
}

export async function verifyFile(inputPath, keyPath) {
  const sink = new Writable({
    write(_chunk, _encoding, callback) {
      callback();
    },
  });
  try {
    await decryptPipeline(inputPath, keyPath, sink);
  } catch (error) {
    throw new Error(`Backup authentication failed: ${error instanceof Error ? error.message : 'invalid key or corrupted file'}`);
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  try {
    if (command === 'validate-key' && args.length === 1) {
      readKeyMaterial(args[0]);
      console.log('Encryption key validation passed.');
      return;
    }
    if (command === 'encrypt' && args.length === 3) {
      await encryptFile(args[0], args[1], args[2]);
      return;
    }
    if (command === 'decrypt' && args.length === 3) {
      await decryptFile(args[0], args[1], args[2]);
      return;
    }
    if (command === 'verify' && args.length === 2) {
      await verifyFile(args[0], args[1]);
      return;
    }
    console.error('Usage: backup-crypto.mjs validate-key <key> | encrypt <in> <out> <key> | decrypt <in> <out> <key> | verify <in> <key>');
    process.exitCode = 2;
  } catch (error) {
    // Never print key material or derived keys.
    console.error(error instanceof Error ? error.message : 'Backup cryptography operation failed');
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  void main();
}
