/** Tiny IndexedDB key-value store for saves. Falls back to localStorage, and fails quietly if neither works. */
const DB = "galactic-dominion", STORE = "saves";
// One connection for the whole session; opening a new one for every read and write made saving and listing slow.
let conn: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  conn ??= new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => { r.result.onclose = () => { conn = null; }; res(r.result); }; r.onerror = () => rej(r.error); });
  conn.catch(() => { conn = null; }); return conn;
}
export async function idbSet(key: string, value: unknown): Promise<boolean> {
  try { const db = await open(); await new Promise<void>((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(value, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); return true; }
  catch { try { localStorage.setItem(DB + ":" + key, JSON.stringify(value)); return true; } catch { return false; } }
}
export async function idbGet(key: string): Promise<unknown> {
  try { const db = await open(); return await new Promise((res, rej) => { const r = db.transaction(STORE, "readonly").objectStore(STORE).get(key); r.onsuccess = () => res(r.result ?? null); r.onerror = () => rej(r.error); }); }
  catch { try { const s = localStorage.getItem(DB + ":" + key); return s ? JSON.parse(s) : null; } catch { return null; } }
}
export async function idbDel(key: string): Promise<void> {
  try { const db = await open(); await new Promise<void>((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
  catch { /* fall through to localStorage */ }
  try { localStorage.removeItem(DB + ":" + key); } catch { /* storage unavailable */ }
}
