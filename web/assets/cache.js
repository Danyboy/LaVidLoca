(() => {
  'use strict';
  const DB = 'life-cache';
  const STORE = 'bootstrap';
  const VERSION = 2;
  const TTL = 24 * 60 * 60 * 1000;

  function open() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('no indexedDB')); return; }
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function get() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get('data');
      req.onsuccess = () => {
        const value = req.result;
        if (!value || value.version !== VERSION || !value.ds) { resolve(null); return; }
        resolve(value);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function set(ds) {
    const db = await open();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ version: VERSION, savedAt: Date.now(), ds }, 'data');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  }

  async function clear() {
    try {
      const db = await open();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete('data');
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (_) { /* noop */ }
  }

  window.LifeCache = { get, set, clear, ttl: TTL, version: VERSION };
})();
