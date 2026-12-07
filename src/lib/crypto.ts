const DB_NAME = 'splitledger_keystore_v1';
const STORE_NAME = 'group_keys';

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'groupId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function generateGroupKey(): Promise<{ key: CryptoKey; rawBase64: string; fingerprint: string }> {
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  const rawBase64 = bytesToBase64(raw);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
  const fingerprint = bytesToBase64(digest).slice(0, 16);
  return { key, rawBase64, fingerprint };
}

export async function importGroupKeyFromBase64(rawBase64: string): Promise<{ key: CryptoKey; fingerprint: string }> {
  const raw = base64ToBytes(rawBase64);
  const rawBuffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
  const key = await crypto.subtle.importKey(
    'raw',
    rawBuffer,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', rawBuffer));
  const fingerprint = bytesToBase64(digest).slice(0, 16);
  return { key, fingerprint };
}

export async function saveGroupKeyLocally(groupId: string, rawBase64: string): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({ groupId, rawBase64, savedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getGroupKeyLocally(groupId: string): Promise<string | null> {
  try {
    const db = await openKeyDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(groupId);
      req.onsuccess = () => resolve(req.result?.rawBase64 ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getAllLocalGroupKeys(): Promise<Record<string, string>> {
  try {
    const db = await openKeyDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const map: Record<string, string> = {};
        for (const item of req.result || []) {
          if (item.groupId && item.rawBase64) {
            map[item.groupId] = item.rawBase64;
          }
        }
        resolve(map);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return {};
  }
}

export async function encryptPayload<T>(key: CryptoKey, data: T): Promise<{ ciphertext: string; iv: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    iv: bytesToBase64(iv),
  };
}

export async function decryptPayload<T>(key: CryptoKey, ciphertext: string, iv: string): Promise<T> {
  const ivBytes = base64ToBytes(iv);
  const cipherBytes = base64ToBytes(ciphertext);
  const ivBuf = ivBytes.buffer.slice(ivBytes.byteOffset, ivBytes.byteOffset + ivBytes.byteLength) as ArrayBuffer;
  const cipherBuf = cipherBytes.buffer.slice(cipherBytes.byteOffset, cipherBytes.byteOffset + cipherBytes.byteLength) as ArrayBuffer;
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(ivBuf) },
    key,
    cipherBuf
  );
  const text = new TextDecoder().decode(plainBuffer);
  return JSON.parse(text) as T;
}

export async function exportEncryptedKeyring(passphrase: string): Promise<string> {
  const keys = await getAllLocalGroupKeys();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const wrappingKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const encoded = new TextEncoder().encode(JSON.stringify(keys));
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrappingKey, encoded)
  );
  return JSON.stringify({
    v: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    data: bytesToBase64(encrypted),
  });
}

export async function importEncryptedKeyring(bundleJson: string, passphrase: string): Promise<number> {
  const parsed = JSON.parse(bundleJson) as { v: number; salt: string; iv: string; data: string };
  const salt = base64ToBytes(parsed.salt);
  const iv = base64ToBytes(parsed.iv);
  const data = base64ToBytes(parsed.data);
  const saltBuf = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  const ivBuf = iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer;
  const dataBuf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;

  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const wrappingKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: new Uint8Array(saltBuf), iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(ivBuf) },
    wrappingKey,
    dataBuf
  );
  const keys = JSON.parse(new TextDecoder().decode(decrypted)) as Record<string, string>;
  let count = 0;
  for (const [groupId, rawBase64] of Object.entries(keys)) {
    await saveGroupKeyLocally(groupId, rawBase64);
    count++;
  }
  return count;
}

export async function hashPin(pin: string, uid: string): Promise<string> {
  const data = new TextEncoder().encode(`splitledger_pin:${uid}:${pin}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return bytesToBase64(hash);
}
