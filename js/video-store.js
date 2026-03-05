const DB_NAME = "sport_makeup_video_db";
const STORE_NAME = "exercise_videos";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "exerciseId" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function runTransaction(mode, handler) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        const request = handler(store);

        tx.oncomplete = () => {
          db.close();
          resolve(request?.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

export function saveVideoProof(exerciseId, file) {
  return runTransaction("readwrite", (store) =>
    store.put({
      exerciseId,
      blob: file,
      name: file.name,
      type: file.type,
      size: file.size,
      updatedAt: new Date().toISOString(),
    }),
  );
}

export function getVideoProof(exerciseId) {
  return runTransaction("readonly", (store) => store.get(exerciseId));
}

export function deleteVideoProof(exerciseId) {
  return runTransaction("readwrite", (store) => store.delete(exerciseId));
}

export function clearAllVideoProofs() {
  return runTransaction("readwrite", (store) => store.clear());
}

export function getAllVideoProofs() {
  return runTransaction("readonly", (store) => store.getAll()).then((records) => records ?? []);
}
