/**
 * IndexedDB 轻量封装。
 * 三个对象仓库：styles / yarns / patterns，主键均为字符串 id。
 * 所有写操作“先改内存 store，再持久化”，DB 失败不阻塞 UI。
 */

const DB_NAME = 'knit-studio-db';
const DB_VERSION = 1;

export type StoreName = 'styles' | 'yarns' | 'patterns';

const STORES: StoreName[] = ['styles', 'yarns', 'patterns'];

export class KnitDB {
  private db: IDBDatabase | null = null;

  open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: 'id' });
          }
        }
      };
      req.onsuccess = () => {
        this.db = req.result;
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
  }

  private tx<T>(
    store: StoreName,
    mode: IDBTransactionMode,
    fn: (s: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error('DB 尚未打开'));
        return;
      }
      const transaction = this.db.transaction(store, mode);
      const request = fn(transaction.objectStore(store));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async getAll<T>(store: StoreName): Promise<T[]> {
    return this.tx<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
  }

  async put<T extends { id: string }>(store: StoreName, value: T): Promise<void> {
    await this.tx(store, 'readwrite', (s) => s.put(value));
  }

  async bulkPut<T extends { id: string }>(store: StoreName, values: T[]): Promise<void> {
    const db = this.db;
    if (!db) throw new Error('DB 尚未打开');
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(store, 'readwrite');
      const os = transaction.objectStore(store);
      for (const v of values) os.put(v);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async delete(store: StoreName, id: string): Promise<void> {
    await this.tx(store, 'readwrite', (s) => s.delete(id));
  }

  async clear(store: StoreName): Promise<void> {
    await this.tx(store, 'readwrite', (s) => s.clear());
  }
}

export const knitDb = new KnitDB();
