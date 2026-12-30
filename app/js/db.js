// Everything a singer makes lives here, on their phone.
//
// RULES (breaking these loses people's takes):
//  - Never change DB_NAME, a store name or a key path.
//  - Never delete a store, and never edit a migration that has shipped.
//  - To change the data, add a new function to the END of MIGRATIONS. It gets
//    the open database and the upgrade transaction, and must keep what's there.
export const DB_NAME = 'greenroom-studio';

const MIGRATIONS = [
  // 1: first release
  db => {
    db.createObjectStore('kv', { keyPath: 'key' });       // settings, studio session, drafts
    db.createObjectStore('audio', { keyPath: 'id' });     // sound files, as ArrayBuffers
    db.createObjectStore('takes', { keyPath: 'id' });     // playlist entries
    db.createObjectStore('volumes', { keyPath: 'id' });   // Vol 1, Vol 2 and their covers
    db.createObjectStore('notes', { keyPath: 'id' });     // journal
    db.createObjectStore('songs', { keyPath: 'id' });     // song list
  },
];
export const DATA_VERSION = MIGRATIONS.length;

let opening = null;
let canClose = () => true;
export const setCanClose = fn => { canClose = fn; };

function open() {
  if (opening) return opening;
  opening = new Promise((ok, no) => {
    const rq = indexedDB.open(DB_NAME, DATA_VERSION);
    rq.onupgradeneeded = e => {
      for (let v = e.oldVersion; v < DATA_VERSION; v++) MIGRATIONS[v](rq.result, rq.transaction);
    };
    rq.onsuccess = () => {
      const db = rq.result;
      db.onclose = () => { opening = null; };
      // A newer copy of the app wants to upgrade. Step aside, but not mid-recording.
      db.onversionchange = () => {
        const step = () => { if (canClose()) { db.close(); opening = null; } else setTimeout(step, 1000); };
        step();
      };
      ok(db);
    };
    rq.onerror = () => { opening = null; no(rq.error); };
  });
  return opening;
}

// Runs fn(stores) in one transaction: either all of it is saved or none of it.
async function tx(names, mode, fn, retry = true) {
  const db = await open();
  let t;
  try { t = db.transaction(names, mode); }
  catch (e) { // iPhones can drop the connection while the app is in the background
    opening = null;
    if (retry) return tx(names, mode, fn, false);
    throw e;
  }
  return new Promise((ok, no) => {
    const rq = fn(Object.fromEntries(names.map(n => [n, t.objectStore(n)])));
    t.oncomplete = () => ok(rq && rq.result);
    t.onerror = t.onabort = () => no(t.error || new Error('Storage failed'));
  });
}

export const get = (store, id) => tx([store], 'readonly', s => s[store].get(id));
export const all = store => tx([store], 'readonly', s => s[store].getAll());
export const keys = store => tx([store], 'readonly', s => s[store].getAllKeys());
export const put = (store, val) => tx([store], 'readwrite', s => s[store].put(val));
export const del = (store, id) => tx([store], 'readwrite', s => s[store].delete(id));
// Several changes at once, all or nothing.
export const write = (names, fn) => tx(names, 'readwrite', fn);
export const putMany = obj => tx(Object.keys(obj), 'readwrite', s => {
  for (const [n, list] of Object.entries(obj)) for (const v of list) s[n].put(v);
});
