// Photos live in IndexedDB on the device. Nothing is ever uploaded.

export interface Photo {
  id: string
  createdAt: number
  width: number
  height: number
  image: Blob
  thumb: Blob
  // The face cut out on a transparent background (PNG), made the first time
  // the photo is viewed with Face only on. null means no face was found.
  face?: Blob | null
}

const DB_NAME = 'agitator'
const STORE = 'photos'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const db = await openDb()
  return db.transaction(STORE, mode).objectStore(STORE)
}

export async function listPhotos(): Promise<Photo[]> {
  const photos = await request<Photo[]>((await store('readonly')).getAll())
  return photos.sort((a, b) => b.createdAt - a.createdAt)
}

export async function savePhoto(photo: Photo): Promise<void> {
  await request((await store('readwrite')).put(photo))
}

export async function deletePhoto(id: string): Promise<void> {
  await request((await store('readwrite')).delete(id))
}
