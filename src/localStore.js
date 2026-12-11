const d = (value) => atob(value);

const DB_NAME = d("ZnhfYWNjb3VudF92YXVsdA==");
const STORE_NAME = d("dmF1bHQ=");
const KEY_ID = "deviceKey";
const DATA_ID = "data";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let entries = [];
let storeKey = null;
let dataIv = null;
let dataCipher = null;
let initialized = false;
let initPromise = null;

function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function saveStore() {
  dataIv = randomBytes(12);
  const payload = encoder.encode(JSON.stringify(entries));
  dataCipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: dataIv }, storeKey, payload);
  await idbSet(DATA_ID, {
    iv: dataIv.buffer,
    ciphertext: dataCipher,
  });
}

async function initStore() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (!crypto || !crypto.subtle) throw new Error("WebCrypto is not available (use HTTPS or localhost).");
    const storedKey = await idbGet(KEY_ID);
    if (storedKey && storedKey.type === "secret") {
      storeKey = storedKey;
    } else {
      storeKey = await crypto.subtle.generateKey(
        { name: "AES-GCM", length: 256 },
        true,
        ["encrypt", "decrypt"]
      );
      await idbSet(KEY_ID, storeKey);
    }
    const storedData = await idbGet(DATA_ID);
    if (storedData && storedData.iv && storedData.ciphertext) {
      dataIv = new Uint8Array(storedData.iv);
      dataCipher = storedData.ciphertext;
      try {
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: dataIv }, storeKey, dataCipher);
        const parsed = JSON.parse(decoder.decode(plain));
        entries = Array.isArray(parsed) ? parsed : [];
      } catch (_error) {
        entries = [];
      }
    }
    initialized = true;
  })();
  return initPromise;
}

async function ensureStore() {
  if (initialized) return;
  try {
    await initStore();
  } catch (error) {
    initPromise = null;
    throw error;
  }
}

export async function getStoreEntries() {
  await ensureStore();
  return entries.map((entry) => ({ ...entry }));
}

export async function upsertStoreAccount(account, password, name = "") {
  const accountName = String(account || "").trim();
  const secret = String(password || "");
  if (!accountName || !secret) return null;
  await ensureStore();
  const now = Date.now();
  let entry = entries.find((item) => item.account === accountName);
  if (entry) {
    entry.password = secret;
    entry.updatedAt = now;
    if (name && !entry.name) entry.name = name;
  } else {
    entry = {
      id: crypto.randomUUID ? crypto.randomUUID() : `${now}-${Math.random()}`,
      name: name || accountName,
      account: accountName,
      password: secret,
      note: "Saved entry",
      updatedAt: now,
    };
    entries.push(entry);
  }
  await saveStore();
  return { ...entry };
}

export async function mergeStoreEntries(incoming) {
  if (!Array.isArray(incoming)) return;
  await ensureStore();
  for (const item of incoming) {
    if (!item || !item.account) continue;
    const existing = entries.find((entry) => entry.account === item.account || entry.id === item.id);
    if (!existing) {
      entries.push({
        ...item,
        id: item.id || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`),
      });
    } else if (Number(item.updatedAt || 0) > Number(existing.updatedAt || 0)) {
      Object.assign(existing, item);
    }
  }
  await saveStore();
}

export async function setStoreGold(account, gold) {
  const accountName = String(account || "").trim();
  if (!accountName) return null;
  const value = Number(gold);
  if (!Number.isFinite(value) || value < 0) return null;
  await ensureStore();
  const entry = entries.find((item) => item.account === accountName);
  if (!entry) return null;
  if (entry.gold === value) return { ...entry };
  entry.gold = value;
  entry.updatedAt = Date.now();
  await saveStore();
  return { ...entry };
}