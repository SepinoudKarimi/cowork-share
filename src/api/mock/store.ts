/**
 * Persistence for the demo backend.
 *
 * IndexedDB is used (not localStorage) because its read-write transactions are serialized and
 * consistent across every tab of the browser. localStorage writes reach other tabs asynchronously,
 * so two tabs could both read "50% left" and both claim it. Inside one transaction we read the
 * database, run the (synchronous) mutation and write it back — the equivalent of the
 * `SELECT … FOR UPDATE` row lock in the Supabase `join_request` function.
 */
import { buildSeed, DB_VERSION, type DemoDb } from "@/data/seed";

const IDB_NAME = "sharebite-demo";
const STORE = "kv";
const KEY = "db";

let connection: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      const idb = req.result;
      idb.onversionchange = () => {
        idb.close();
        connection = null;
      };
      resolve(idb);
    };
    req.onerror = () => {
      connection = null;
      reject(req.error);
    };
  });
  return connection;
}

/**
 * Atomically read the database, run `fn` on it and (unless `write` is false) persist the result.
 * If `fn` throws, the transaction is aborted and nothing is written (rollback).
 * The database is seeded with sample data the first time it is touched.
 */
export async function transact<T>(fn: (db: DemoDb) => T, { write = true }: { write?: boolean } = {}): Promise<T> {
  const idb = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = idb.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    let result: T;
    let failure: unknown;
    let failed = false;
    const req = store.get(KEY);
    req.onsuccess = () => {
      const existing = req.result as DemoDb | undefined;
      const fresh = !existing || existing.version !== DB_VERSION;
      const db = fresh ? buildSeed() : existing;
      try {
        result = fn(db);
        if (write || fresh) store.put(db, KEY);
      } catch (e) {
        failed = true;
        failure = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failed ? failure : tx.error);
  });
}

/** Remove all demo data; the next access re-seeds the sample data. */
export async function clearStore() {
  const idb = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = idb.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Test/debug helpers. */
export const readDb = () => transact((db) => structuredClone(db), { write: false });
export const writeDb = (mutate: (db: DemoDb) => void) => transact((db) => void mutate(db));
