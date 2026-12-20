import { collection, deleteDoc, doc, getDocs, orderBy, query, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable, deleteObject } from 'firebase/storage';
import type { ApkBinaryChunk, ApkBinaryManifest } from '../types';
import { calculateSha256, isValidZipHeader } from './apkValidator';
import {
  firebaseAuth,
  firebaseStorage,
  firestoreDb,
  shouldAttemptFirestoreWrite,
  runFirestoreWriteWithTimeout,
} from './firebase';

const IDB_NAME = 'AppDropBinaryDB';
const IDB_STORE = 'apk_binaries';
const CACHE_NAME = 'appdrop-apk-cache';
const EXPRESS_CHUNK_SIZE = 2 * 1024 * 1024;
const FIRESTORE_CHUNK_SIZE = 614_400; // 600 KB raw -> ~800 KB base64
const FIRESTORE_MAX_MIRROR_BYTES = 100 * 1024 * 1024;

function openBinaryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'versionId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveToIndexedDb(versionId: string, blob: Blob, fileName: string, sha256: string): Promise<void> {
  try {
    const db = await openBinaryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({
        versionId,
        fileName,
        sha256,
        blob,
        storedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal local persistence fallback
  }
}

async function getFromIndexedDb(versionId: string): Promise<Blob | null> {
  try {
    const db = await openBinaryDb();
    const record = await new Promise<{ blob?: Blob } | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(versionId);
      req.onsuccess = () => resolve(req.result as { blob?: Blob } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

async function deleteFromIndexedDb(versionId: string): Promise<void> {
  try {
    const db = await openBinaryDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(versionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
}

async function saveToCacheApi(versionId: string, blob: Blob): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const cache = await caches.open(CACHE_NAME);
    const response = new Response(blob, {
      headers: { 'Content-Type': 'application/vnd.android.package-archive' },
    });
    await cache.put(`/apk-cache/${encodeURIComponent(versionId)}`, response);
  } catch {
    // Non-fatal
  }
}

async function getFromCacheApi(versionId: string): Promise<Blob | null> {
  try {
    if (typeof caches === 'undefined') return null;
    const cache = await caches.open(CACHE_NAME);
    const match = await cache.match(`/apk-cache/${encodeURIComponent(versionId)}`);
    return match ? await match.blob() : null;
  } catch {
    return null;
  }
}

async function deleteFromCacheApi(versionId: string): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const cache = await caches.open(CACHE_NAME);
    await cache.delete(`/apk-cache/${encodeURIComponent(versionId)}`);
  } catch {
    // Ignore
  }
}

export async function getLocalBinaryStats(): Promise<{ count: number; totalBytes: number }> {
  try {
    const db = await openBinaryDb();
    const rows = await new Promise<Array<{ blob?: Blob }>>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => resolve((req.result as Array<{ blob?: Blob }>) ?? []);
      req.onerror = () => resolve([]);
    });
    db.close();
    return {
      count: rows.length,
      totalBytes: rows.reduce((sum, r) => sum + (r.blob?.size ?? 0), 0),
    };
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export async function purgeAllLocalBinaries(): Promise<void> {
  try {
    const db = await openBinaryDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
  try {
    if (typeof caches !== 'undefined') {
      await caches.delete(CACHE_NAME);
    }
  } catch {
    // Ignore
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface SaveApkBinaryOptions {
  appId: string;
  versionId: string;
  file: File;
  sha256: string;
  backendAvailable: boolean;
  apiBasePath?: string;
  onProgress?: (percent: number, transferred: number, message: string) => void;
  signal?: AbortSignal;
}

export interface SaveApkBinaryResult {
  tiersSaved: string[];
  downloadUrl?: string;
  apkPath: string;
}

export async function saveApkBinary(opts: SaveApkBinaryOptions): Promise<SaveApkBinaryResult> {
  const {
    appId,
    versionId,
    file,
    sha256,
    backendAvailable,
    apiBasePath = '',
    onProgress,
    signal,
  } = opts;
  const tiersSaved: string[] = [];
  const prefix = apiBasePath.replace(/\/$/, '');
  const apkPath = `/published/${appId}/${versionId}/${file.name}`;
  let downloadUrl: string | undefined;

  // Tier 1: Local Browser (IndexedDB + Cache API)
  onProgress?.(10, 0, 'Caching APK binary locally...');
  await saveToIndexedDb(versionId, file, file.name, sha256);
  await saveToCacheApi(versionId, file);
  tiersSaved.push('indexeddb', 'cache-api');

  // Tier 2: Express Disk Server (chunked upload with SHA-256 check + multipart fallback)
  if (backendAvailable) {
    let uploadedToServer = false;
    try {
      const initRes = await fetch(`${prefix}/api/apks/upload/init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appId,
          versionId,
          fileName: file.name,
          totalBytes: file.size,
          sha256,
        }),
        signal,
      });

      if (initRes.ok) {
        const initData = (await initRes.json()) as { chunkSize?: number };
        const chunkSize = initData.chunkSize ?? EXPRESS_CHUNK_SIZE;
        let offset = 0;
        while (offset < file.size) {
          if (signal?.aborted) {
            void fetch(`${prefix}/api/apks/upload/${encodeURIComponent(versionId)}`, {
              method: 'DELETE',
            }).catch(() => {});
            throw new DOMException('Upload cancelled', 'AbortError');
          }
          const slice = file.slice(offset, Math.min(file.size, offset + chunkSize));
          const chunkRes = await fetch(
            `${prefix}/api/apks/upload/chunk?versionId=${encodeURIComponent(versionId)}&offset=${offset}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/octet-stream' },
              body: await slice.arrayBuffer(),
              signal,
            }
          );
          if (!chunkRes.ok) {
            throw new Error(`Chunk upload failed at offset ${offset}`);
          }
          offset += slice.size;
          const pct = Math.min(92, 15 + Math.round((offset / Math.max(1, file.size)) * 75));
          onProgress?.(pct, offset, 'Uploading original APK chunks to server...');
        }

        const completeRes = await fetch(`${prefix}/api/apks/upload/complete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId, versionId, fileName: file.name, sha256, totalBytes: file.size }),
          signal,
        });
        if (completeRes.ok) {
          tiersSaved.push('express-disk');
          downloadUrl = `${prefix}/api/apks/${encodeURIComponent(versionId)}/download`;
          uploadedToServer = true;
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      // Fall through to multipart single-POST fallback below
    }

    if (!uploadedToServer && !signal?.aborted) {
      try {
        onProgress?.(60, 0, 'Retrying upload via direct multipart stream...');
        const formData = new FormData();
        formData.append('versionId', versionId);
        formData.append('appId', appId);
        formData.append('fileName', file.name);
        formData.append('sha256', sha256);
        formData.append('apk', file, file.name);
        const multiRes = await fetch(`${prefix}/api/apks/upload`, {
          method: 'POST',
          body: formData,
          signal,
        });
        if (multiRes.ok) {
          tiersSaved.push('express-disk');
          downloadUrl = `${prefix}/api/apks/${encodeURIComponent(versionId)}/download`;
          uploadedToServer = true;
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') throw err;
      }
    }

    if (!uploadedToServer) {
      throw new Error('Could not save the original APK file to the server. Please try again.');
    }
  }

  // Tier 3: Firebase Cloud Storage (if configured, authenticated & bucket accessible)
  if (firebaseStorage && firebaseAuth?.currentUser && !signal?.aborted) {
    try {
      const storageRef = ref(firebaseStorage, `published/${appId}/${versionId}/${file.name}`);
      const task = uploadBytesResumable(storageRef, file);
      const url = await new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => {
          task.cancel();
          reject(new Error('Storage bucket preflight timeout'));
        }, 5000);
        task.on(
          'state_changed',
          () => {},
          (error) => {
            clearTimeout(timeout);
            reject(error);
          },
          () => {
            clearTimeout(timeout);
            void getDownloadURL(task.snapshot.ref).then(resolve).catch(reject);
          }
        );
      });
      downloadUrl = url;
      tiersSaved.push('firebase-storage');
    } catch {
      // Bucket not provisioned; gracefully skip
    }
  }

  // Tier 4: Firestore chunk mirror (<= 100 MB, when configured & quota allows)
  if (
    firestoreDb &&
    shouldAttemptFirestoreWrite() &&
    file.size <= FIRESTORE_MAX_MIRROR_BYTES &&
    !signal?.aborted
  ) {
    try {
      const chunkCount = Math.ceil(file.size / FIRESTORE_CHUNK_SIZE);
      const manifest: ApkBinaryManifest = {
        versionId,
        appId,
        fileName: file.name,
        totalBytes: file.size,
        sha256,
        chunkCount,
        chunkSize: FIRESTORE_CHUNK_SIZE,
        uploadedAt: new Date().toISOString(),
      };
      const manifestResult = await runFirestoreWriteWithTimeout(
        setDoc(doc(firestoreDb, 'apkBinaries', versionId), manifest),
        3500,
        'apk_manifest_write'
      );
      if (manifestResult.ok) {
        let allOk = true;
        for (let i = 0; i < chunkCount; i++) {
          if (signal?.aborted) break;
          const offset = i * FIRESTORE_CHUNK_SIZE;
          const slice = file.slice(offset, Math.min(file.size, offset + FIRESTORE_CHUNK_SIZE));
          const bytes = new Uint8Array(await slice.arrayBuffer());
          const chunk: ApkBinaryChunk = {
            index: i,
            offset,
            byteLength: bytes.length,
            data: uint8ToBase64(bytes),
          };
          const writeRes = await runFirestoreWriteWithTimeout(
            setDoc(doc(firestoreDb, 'apkBinaries', versionId, 'chunks', String(i)), chunk),
            3500,
            'apk_chunk_write'
          );
          if (!writeRes.ok) {
            allOk = false;
            break;
          }
        }
        if (allOk) tiersSaved.push('firestore-mirror');
      }
    } catch {
      // Non-fatal fallback
    }
  }

  onProgress?.(100, file.size, 'Binary persisted across available tiers.');
  return { tiersSaved, downloadUrl, apkPath };
}

export async function probeApkDownloadReadiness(
  versionId: string,
  backendAvailable: boolean,
  apiBasePath = ''
): Promise<{ ready: boolean; source: 'express' | 'local' | 'none'; sizeBytes?: number; deleted?: boolean }> {
  const prefix = apiBasePath.replace(/\/$/, '');
  if (backendAvailable) {
    try {
      const res = await fetch(`${prefix}/api/apks/${encodeURIComponent(versionId)}/status`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { ready?: boolean; sizeBytes?: number; deleted?: boolean };
        if (data.deleted) return { ready: false, source: 'none', deleted: true };
        if (data.ready) return { ready: true, source: 'express', sizeBytes: data.sizeBytes };
      }
    } catch {
      // Fall through to local check
    }
  }
  const local = await getFromIndexedDb(versionId);
  if (local) return { ready: true, source: 'local', sizeBytes: local.size };
  const cached = await getFromCacheApi(versionId);
  if (cached) return { ready: true, source: 'local', sizeBytes: cached.size };
  return { ready: false, source: 'none' };
}

export async function getApkBinary(
  versionId: string,
  opts: { backendAvailable?: boolean; apiBasePath?: string; downloadUrl?: string } = {}
): Promise<Blob | null> {
  // 1. IndexedDB
  const idbBlob = await getFromIndexedDb(versionId);
  if (idbBlob) return idbBlob;

  // 2. Cache API
  const cachedBlob = await getFromCacheApi(versionId);
  if (cachedBlob) return cachedBlob;

  // 3. Express Disk Server
  if (opts.backendAvailable) {
    const prefix = (opts.apiBasePath ?? '').replace(/\/$/, '');
    try {
      const res = await fetch(`${prefix}/api/apks/${encodeURIComponent(versionId)}/download`);
      if (res.ok) return await res.blob();
    } catch {
      // Continue
    }
  }

  // 4. External / Storage HTTPS URL
  if (opts.downloadUrl && /^https:\/\//i.test(opts.downloadUrl)) {
    try {
      const res = await fetch(opts.downloadUrl);
      if (res.ok) return await res.blob();
    } catch {
      // Continue
    }
  }

  // 5. Firestore chunk mirror
  if (firestoreDb) {
    try {
      const q = query(
        collection(firestoreDb, 'apkBinaries', versionId, 'chunks'),
        orderBy('index', 'asc')
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const parts = snap.docs.map((d) => {
          const data = d.data() as ApkBinaryChunk;
          const arr = base64ToUint8(data.data);
          return arr.slice().buffer;
        });
        return new Blob(parts, { type: 'application/vnd.android.package-archive' });
      }
    } catch {
      // Continue
    }
  }

  return null;
}

export async function verifyApkBinary(
  blob: Blob,
  expectedSha256?: string
): Promise<{ valid: boolean; reason?: string; actualSha256?: string }> {
  if (!blob || blob.size === 0) {
    return { valid: false, reason: 'APK file is empty or could not be retrieved.' };
  }
  const head = new Uint8Array(await blob.slice(0, Math.min(4, blob.size)).arrayBuffer());
  if (!isValidZipHeader(head)) {
    return { valid: false, reason: 'Downloaded binary is not a valid APK/ZIP archive.' };
  }
  const actualSha256 = await calculateSha256(blob);
  if (expectedSha256 && actualSha256.toLowerCase() !== expectedSha256.toLowerCase()) {
    return {
      valid: false,
      reason: 'SHA-256 integrity check failed. Please retry download.',
      actualSha256,
    };
  }
  return { valid: true, actualSha256 };
}

export async function deleteApkBinary(
  appId: string,
  versionId: string,
  fileName?: string,
  apiBasePath = '',
  opts: { skipExpressDelete?: boolean } = {}
): Promise<void> {
  await deleteFromIndexedDb(versionId);
  await deleteFromCacheApi(versionId);

  if (!opts.skipExpressDelete) {
    const prefix = apiBasePath.replace(/\/$/, '');
    try {
      await fetch(`${prefix}/api/apks/${encodeURIComponent(versionId)}`, { method: 'DELETE' });
    } catch {
      // Caller verifies authoritative server delete separately
    }
  }

  if (firebaseStorage && firebaseAuth?.currentUser && fileName) {
    void deleteObject(ref(firebaseStorage, `published/${appId}/${versionId}/${fileName}`)).catch(
      () => {}
    );
  }
  if (firestoreDb && shouldAttemptFirestoreWrite()) {
    void runFirestoreWriteWithTimeout(
      deleteDoc(doc(firestoreDb, 'apkBinaries', versionId)),
      3000,
      'delete_apk_manifest'
    );
  }
}
