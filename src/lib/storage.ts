import type { Session } from "./engine";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("fraudwatch-v1", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("sessions", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function saveSession(session: Session) {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("sessions", "readwrite");
      tx.objectStore("sessions").put(session);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function loadSessions(): Promise<Session[]> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction("sessions").objectStore("sessions").getAll();
      req.onsuccess = () =>
        resolve(
          req.result.sort((a: Session, b: Session) => b.started - a.started),
        );
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
