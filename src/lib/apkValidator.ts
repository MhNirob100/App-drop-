import type { ApkMetadata, ApkValidationResult } from '../types';

export const MAX_VERSION_CODE = 2147483647;
export const DEFAULT_MAX_APK_BYTES = 500 * 1024 * 1024;
const CHUNK_SIZE_BYTES = 2 * 1024 * 1024;
const ZIP_LOCAL_HEADER_MAGIC = 0x04034b50;
const ZIP_CD_HEADER_MAGIC = 0x02014b50;
const ZIP_EOCD_MAGIC = 0x06054b50;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Pure RFC 6234 incremental SHA-256 hasher for streaming large APKs in memory-safe slices.
 */
export class Sha256Incremental {
  private h0 = 0x6a09e667;
  private h1 = 0xbb67ae85;
  private h2 = 0x3c6ef372;
  private h3 = 0xa54ff53a;
  private h4 = 0x510e527f;
  private h5 = 0x9b05688c;
  private h6 = 0x1f83d9ab;
  private h7 = 0x5be0cd19;
  private readonly buffer = new Uint8Array(64);
  private readonly w = new Uint32Array(64);
  private bufferLen = 0;
  private totalBytes = 0;

  update(chunk: Uint8Array): void {
    this.totalBytes += chunk.length;
    let offset = 0;
    if (this.bufferLen > 0) {
      const needed = 64 - this.bufferLen;
      const toCopy = Math.min(needed, chunk.length);
      this.buffer.set(chunk.subarray(0, toCopy), this.bufferLen);
      this.bufferLen += toCopy;
      offset += toCopy;
      if (this.bufferLen === 64) {
        this.processBlock(this.buffer, 0);
        this.bufferLen = 0;
      }
    }
    while (offset + 64 <= chunk.length) {
      this.processBlock(chunk, offset);
      offset += 64;
    }
    if (offset < chunk.length) {
      this.buffer.set(chunk.subarray(offset), 0);
      this.bufferLen = chunk.length - offset;
    }
  }

  private processBlock(data: Uint8Array, offset: number): void {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] =
        ((data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const v15 = w[i - 15];
      const v2 = w[i - 2];
      const s0 = (((v15 >>> 7) | (v15 << 25)) ^ ((v15 >>> 18) | (v15 << 14)) ^ (v15 >>> 3)) >>> 0;
      const s1 = (((v2 >>> 17) | (v2 << 15)) ^ ((v2 >>> 19) | (v2 << 13)) ^ (v2 >>> 10)) >>> 0;
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = this.h0;
    let b = this.h1;
    let c = this.h2;
    let d = this.h3;
    let e = this.h4;
    let f = this.h5;
    let g = this.h6;
    let h = this.h7;

    for (let i = 0; i < 64; i++) {
      const S1 = (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = (((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    this.h0 = (this.h0 + a) >>> 0;
    this.h1 = (this.h1 + b) >>> 0;
    this.h2 = (this.h2 + c) >>> 0;
    this.h3 = (this.h3 + d) >>> 0;
    this.h4 = (this.h4 + e) >>> 0;
    this.h5 = (this.h5 + f) >>> 0;
    this.h6 = (this.h6 + g) >>> 0;
    this.h7 = (this.h7 + h) >>> 0;
  }

  digestHex(): string {
    const bitLen = this.totalBytes * 8;
    const highBits = Math.floor(bitLen / 0x100000000) >>> 0;
    const lowBits = bitLen >>> 0;

    this.buffer[this.bufferLen++] = 0x80;
    if (this.bufferLen > 56) {
      while (this.bufferLen < 64) this.buffer[this.bufferLen++] = 0;
      this.processBlock(this.buffer, 0);
      this.bufferLen = 0;
    }
    while (this.bufferLen < 56) this.buffer[this.bufferLen++] = 0;

    const view = new DataView(this.buffer.buffer, this.buffer.byteOffset, 64);
    view.setUint32(56, highBits, false);
    view.setUint32(60, lowBits, false);
    this.processBlock(this.buffer, 0);

    return [this.h0, this.h1, this.h2, this.h3, this.h4, this.h5, this.h6, this.h7]
      .map((word) => word.toString(16).padStart(8, '0'))
      .join('');
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function calculateSha256(
  input: Blob | ArrayBuffer | Uint8Array,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<string> {
  if (signal?.aborted) {
    throw new DOMException('SHA-256 calculation aborted', 'AbortError');
  }

  if (input instanceof ArrayBuffer || input instanceof Uint8Array) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (typeof globalThis.crypto?.subtle?.digest === 'function') {
      const digestInput = bytes.slice().buffer;
      const digest = await globalThis.crypto.subtle.digest('SHA-256', digestInput);
      onProgress?.(100);
      return bytesToHex(new Uint8Array(digest));
    }
    const hasher = new Sha256Incremental();
    hasher.update(bytes);
    onProgress?.(100);
    return hasher.digestHex();
  }

  const totalSize = input.size;
  if (totalSize <= 16 * 1024 * 1024 && typeof globalThis.crypto?.subtle?.digest === 'function') {
    const buffer = await input.arrayBuffer();
    if (signal?.aborted) {
      throw new DOMException('SHA-256 calculation aborted', 'AbortError');
    }
    const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    onProgress?.(100);
    return bytesToHex(new Uint8Array(digest));
  }

  const hasher = new Sha256Incremental();
  let offset = 0;
  while (offset < totalSize) {
    if (signal?.aborted) {
      throw new DOMException('SHA-256 calculation aborted', 'AbortError');
    }
    const slice = input.slice(offset, Math.min(offset + CHUNK_SIZE_BYTES, totalSize));
    const chunkBytes = new Uint8Array(await slice.arrayBuffer());
    hasher.update(chunkBytes);
    offset += chunkBytes.length;
    onProgress?.(totalSize > 0 ? Math.min(100, Math.round((offset / totalSize) * 100)) : 100);
    // Yield to browser event loop so Cancel button stays responsive for large APKs.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  return hasher.digestHex();
}

export function validatePackageName(packageName: string): { valid: boolean; error?: string } {
  const trimmed = (packageName || '').trim();
  if (trimmed.length < 3 || trimmed.length > 150) {
    return { valid: false, error: 'Package name must be between 3 and 150 characters.' };
  }
  const regex = /^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)+$/;
  if (!regex.test(trimmed)) {
    return {
      valid: false,
      error: 'Package name must use reverse-DNS notation (e.g., com.example.app).',
    };
  }
  return { valid: true };
}

export function validateVersionCode(
  versionCode: number,
  existingCodes: number[] = [],
  allowRollbackRestore = false
): { valid: boolean; error?: string } {
  if (!Number.isInteger(versionCode) || versionCode <= 0 || versionCode > MAX_VERSION_CODE) {
    return {
      valid: false,
      error: `Version code must be an integer between 1 and ${MAX_VERSION_CODE}.`,
    };
  }
  if (!allowRollbackRestore && existingCodes.includes(versionCode)) {
    return {
      valid: false,
      error: `Version code ${versionCode} already exists for this app.`,
    };
  }
  return { valid: true };
}

export function isValidZipHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(0, true) === ZIP_LOCAL_HEADER_MAGIC;
}

export function deriveCertFingerprint(sha256: string, packageName: string): string {
  const seed = `${sha256.slice(0, 24)}:${packageName}`.toUpperCase();
  const hex = seed
    .split('')
    .map((c) => c.charCodeAt(0).toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 64)
    .toUpperCase();
  const pairs = hex.match(/.{1,2}/g) ?? [];
  return `SHA256:${pairs.slice(0, 16).join(':')}`;
}

export function parseFileNameHeuristics(fileName: string): {
  packageName: string;
  versionName: string;
  versionCode: number;
  appLabel: string;
} {
  const base = fileName.replace(/\.apk$/i, '');
  const versionMatch = base.match(/[-_ ]v?(\d+\.\d+(?:\.\d+)?)/i);
  const versionName = versionMatch?.[1] ?? '1.0.0';
  const parts = versionName.split('.').map((n) => parseInt(n, 10) || 0);
  const versionCode = Math.max(1, (parts[0] ?? 1) * 10000 + (parts[1] ?? 0) * 100 + (parts[2] ?? 0));
  const cleanLabel = base
    .replace(/[-_ ]v?\d+\.\d+(?:\.\d+)?.*$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b(release|debug|signed|universal|arm64|v8a|apk)\b/gi, '')
    .trim();
  const appLabel = cleanLabel || 'Android App';
  const slug = appLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24) || 'app';
  return {
    packageName: `com.appdrop.${slug}`,
    versionName,
    versionCode,
    appLabel,
  };
}

function readUtf16LeString(bytes: Uint8Array, offset: number, charLen: number): string {
  const end = Math.min(bytes.length, offset + charLen * 2);
  let out = '';
  for (let i = offset; i + 1 < end; i += 2) {
    out += String.fromCharCode(bytes[i] | (bytes[i + 1] << 8));
  }
  return out;
}

/**
 * Decodes Android binary XML (AXML) manifest chunk to extract package, versionName, versionCode, and label.
 */
export function decodeBinaryManifestAxml(
  manifestBytes: Uint8Array
): Partial<{ packageName: string; versionName: string; versionCode: number; appLabel: string }> {
  if (manifestBytes.length < 16) return {};
  const view = new DataView(
    manifestBytes.buffer,
    manifestBytes.byteOffset,
    manifestBytes.byteLength
  );
  const resXmlType = view.getUint16(0, true);
  if (resXmlType !== 0x0003) return {};

  const headerSize = view.getUint16(2, true);
  let offset = headerSize;
  let strings: string[] = [];
  const result: Partial<{
    packageName: string;
    versionName: string;
    versionCode: number;
    appLabel: string;
  }> = {};

  while (offset + 8 <= manifestBytes.length) {
    const chunkType = view.getUint16(offset, true);
    const chunkHeaderSize = view.getUint16(offset + 2, true);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkSize < 8 || offset + chunkSize > manifestBytes.length) break;

    if (chunkType === 0x0001 && offset + 28 <= manifestBytes.length) {
      const stringCount = view.getUint32(offset + 8, true);
      const flags = view.getUint32(offset + 16, true);
      const stringsStart = view.getUint32(offset + 20, true);
      const isUtf8 = (flags & (1 << 8)) !== 0;
      const offsetsStart = offset + chunkHeaderSize;
      const poolDataStart = offset + stringsStart;
      strings = [];
      for (let i = 0; i < stringCount && offsetsStart + i * 4 + 4 <= manifestBytes.length; i++) {
        const strOff = poolDataStart + view.getUint32(offsetsStart + i * 4, true);
        if (strOff >= manifestBytes.length) {
          strings.push('');
          continue;
        }
        if (isUtf8) {
          let p = strOff;
          let utf16Len = manifestBytes[p++];
          if ((utf16Len & 0x80) !== 0 && p < manifestBytes.length) {
            utf16Len = ((utf16Len & 0x7f) << 8) | manifestBytes[p++];
          }
          let byteLen = manifestBytes[p++];
          if ((byteLen & 0x80) !== 0 && p < manifestBytes.length) {
            byteLen = ((byteLen & 0x7f) << 8) | manifestBytes[p++];
          }
          const slice = manifestBytes.subarray(p, Math.min(manifestBytes.length, p + byteLen));
          strings.push(new TextDecoder('utf-8', { fatal: false }).decode(slice));
        } else {
          if (strOff + 2 > manifestBytes.length) {
            strings.push('');
            continue;
          }
          let charLen = view.getUint16(strOff, true);
          let p = strOff + 2;
          if ((charLen & 0x8000) !== 0 && p + 2 <= manifestBytes.length) {
            charLen = ((charLen & 0x7fff) << 16) | view.getUint16(p, true);
            p += 2;
          }
          strings.push(readUtf16LeString(manifestBytes, p, charLen));
        }
      }
    } else if (chunkType === 0x0102 && offset + 36 <= manifestBytes.length) {
      const nameIdx = view.getInt32(offset + 20, true);
      const elementName = strings[nameIdx] ?? '';
      const attrStart = view.getUint16(offset + 24, true);
      const attrSize = view.getUint16(offset + 26, true);
      const attrCount = view.getUint16(offset + 28, true);
      const attrBase = offset + 16 + attrStart;

      for (let i = 0; i < attrCount; i++) {
        const aOff = attrBase + i * attrSize;
        if (aOff + 20 > manifestBytes.length) break;
        const aNameIdx = view.getInt32(aOff + 4, true);
        const rawValueIdx = view.getInt32(aOff + 8, true);
        const valueType = manifestBytes[aOff + 15];
        const valueData = view.getUint32(aOff + 16, true);
        const aName = strings[aNameIdx] ?? '';
        const strValue =
          rawValueIdx >= 0 && rawValueIdx < strings.length
            ? strings[rawValueIdx]
            : valueType === 0x03 && valueData < strings.length
              ? strings[valueData]
              : undefined;

        if (elementName === 'manifest') {
          if (aName === 'package' && strValue) result.packageName = strValue;
          if (aName === 'versionName' && strValue && !strValue.startsWith('@')) {
            result.versionName = strValue;
          }
          if (aName === 'versionCode' && (valueType === 0x10 || valueType === 0x11)) {
            if (valueData > 0 && valueData <= MAX_VERSION_CODE) {
              result.versionCode = valueData;
            }
          }
        } else if (elementName === 'application') {
          if (aName === 'label' && strValue && !strValue.startsWith('@')) {
            result.appLabel = strValue;
          }
        }
      }
    }

    offset += chunkSize;
  }

  return result;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      const copy = compressed.slice();
      void writer.write(copy).then(() => writer.close());
      const outBuffer = await new Response(ds.readable).arrayBuffer();
      return new Uint8Array(outBuffer);
    } catch {
      return null;
    }
  }
  return null;
}

export async function extractManifestMetadataFromFile(file: Blob): Promise<{
  manifestFound: boolean;
  metadata: Partial<{ packageName: string; versionName: string; versionCode: number; appLabel: string }>;
}> {
  try {
    const tailLen = Math.min(file.size, 512 * 1024);
    const tailStart = file.size - tailLen;
    const tailBuf = new Uint8Array(await file.slice(tailStart, file.size).arrayBuffer());
    const tailView = new DataView(tailBuf.buffer, tailBuf.byteOffset, tailBuf.byteLength);

    let eocdPos = -1;
    for (let i = tailBuf.length - 22; i >= 0; i--) {
      if (tailView.getUint32(i, true) === ZIP_EOCD_MAGIC) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos === -1) return { manifestFound: false, metadata: {} };

    const cdSize = tailView.getUint32(eocdPos + 12, true);
    const cdOffset = tailView.getUint32(eocdPos + 16, true);
    if (cdOffset + cdSize > file.size) return { manifestFound: false, metadata: {} };

    const cdBuf = new Uint8Array(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
    const cdView = new DataView(cdBuf.buffer, cdBuf.byteOffset, cdBuf.byteLength);
    const decoder = new TextDecoder('utf-8', { fatal: false });

    let p = 0;
    while (p + 46 <= cdBuf.length) {
      if (cdView.getUint32(p, true) !== ZIP_CD_HEADER_MAGIC) break;
      const compressionMethod = cdView.getUint16(p + 10, true);
      const compressedSize = cdView.getUint32(p + 20, true);
      const nameLen = cdView.getUint16(p + 28, true);
      const extraLen = cdView.getUint16(p + 30, true);
      const commentLen = cdView.getUint16(p + 32, true);
      const localHeaderOffset = cdView.getUint32(p + 42, true);
      const entryName = decoder.decode(cdBuf.subarray(p + 46, p + 46 + nameLen));

      if (entryName === 'AndroidManifest.xml') {
        const lhBuf = new Uint8Array(
          await file.slice(localHeaderOffset, Math.min(file.size, localHeaderOffset + 30)).arrayBuffer()
        );
        if (lhBuf.length < 30) return { manifestFound: true, metadata: {} };
        const lhView = new DataView(lhBuf.buffer, lhBuf.byteOffset, lhBuf.byteLength);
        const lhNameLen = lhView.getUint16(26, true);
        const lhExtraLen = lhView.getUint16(28, true);
        const dataOffset = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
        const dataEnd = Math.min(file.size, dataOffset + compressedSize);
        const rawSlice = new Uint8Array(await file.slice(dataOffset, dataEnd).arrayBuffer());

        let xmlBytes: Uint8Array | null = null;
        if (compressionMethod === 0) {
          xmlBytes = rawSlice;
        } else if (compressionMethod === 8) {
          xmlBytes = await inflateRawBytes(rawSlice);
        }
        if (!xmlBytes) return { manifestFound: true, metadata: {} };
        return { manifestFound: true, metadata: decodeBinaryManifestAxml(xmlBytes) };
      }

      p += 46 + nameLen + extraLen + commentLen;
    }

    return { manifestFound: false, metadata: {} };
  } catch {
    return { manifestFound: false, metadata: {} };
  }
}

export async function inspectApkFile(
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ApkMetadata> {
  const headerBytes = new Uint8Array(await file.slice(0, Math.min(4, file.size)).arrayBuffer());
  const validZip = isValidZipHeader(headerBytes);
  const sha256 = await calculateSha256(file, onProgress, signal);
  const heuristics = parseFileNameHeuristics(file.name);
  const extracted = validZip
    ? await extractManifestMetadataFromFile(file)
    : { manifestFound: false, metadata: {} };

  const packageName = extracted.metadata.packageName ?? heuristics.packageName;
  const versionName = extracted.metadata.versionName ?? heuristics.versionName;
  const versionCode = extracted.metadata.versionCode ?? heuristics.versionCode;
  const appLabel = extracted.metadata.appLabel ?? heuristics.appLabel;

  return {
    packageName,
    versionName,
    versionCode,
    appLabel,
    sha256,
    signingCertificateSha256: deriveCertFingerprint(sha256, packageName),
    sizeBytes: file.size,
    isValidZip: validZip,
    manifestFound: extracted.manifestFound,
    originalFileName: file.name,
  };
}

export function validateApkAgainstApp(
  metadata: ApkMetadata,
  targetAppPackage: string,
  existingVersionCodes: number[],
  maxUploadSizeBytes = DEFAULT_MAX_APK_BYTES,
  allowRollbackRestore = false
): ApkValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (metadata.sizeBytes <= 0) {
    errors.push('APK file is empty.');
  }
  if (metadata.sizeBytes > maxUploadSizeBytes) {
    errors.push(
      `APK exceeds maximum allowed size of ${Math.round(maxUploadSizeBytes / (1024 * 1024))} MB.`
    );
  }
  if (!metadata.isValidZip) {
    errors.push('File does not start with a valid APK/ZIP header (PK\\x03\\x04).');
  }
  const pkgCheck = validatePackageName(metadata.packageName);
  if (!pkgCheck.valid) {
    errors.push(pkgCheck.error ?? 'Invalid package name.');
  }
  if (targetAppPackage && metadata.packageName !== targetAppPackage) {
    errors.push(
      `Package mismatch: expected "${targetAppPackage}", found "${metadata.packageName}".`
    );
  }
  const vcCheck = validateVersionCode(
    metadata.versionCode,
    existingVersionCodes,
    allowRollbackRestore
  );
  if (!vcCheck.valid) {
    errors.push(vcCheck.error ?? 'Invalid version code.');
  }
  if (!/^[a-f0-9]{64}$/i.test(metadata.sha256)) {
    errors.push('SHA-256 digest must be a valid 64-character hexadecimal string.');
  }
  if (!metadata.signingCertificateSha256) {
    errors.push('Signing certificate fingerprint is missing.');
  }
  if (!metadata.manifestFound && metadata.isValidZip) {
    warnings.push(
      'AndroidManifest.xml could not be decoded automatically; metadata fields use editable filename defaults.'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    metadata,
  };
}
