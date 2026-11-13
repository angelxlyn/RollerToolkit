import { useEffect, useState } from 'react'

/**
 * Wallpapers a visitor uploads. They are kept in that visitor's own browser
 * (IndexedDB): nothing is sent to a server, and other visitors never see them.
 */
export const USER_PREFIX = 'user:'
const DB_NAME = 'rt-desktop'
const STORE = 'wallpapers'
const CHANGE_EVENT = 'rt-user-wallpapers'
const MAX_W = 2560, MAX_H = 1600
export const MAX_UPLOAD_MB = 25

interface StoredWallpaper { id: string; name: string; blob: Blob; added: number }
export interface UserWallpaper { id: string; name: string; url: string }

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('This browser cannot store wallpapers.'))
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id' }) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Could not open storage.'))
  })
}

async function withStore<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = run(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error ?? new Error('Storage error.'))
      tx.onabort = () => reject(tx.error ?? new Error('Storage is full.'))
    })
  } finally { db.close() }
}

/** Shrink very large pictures (keeps storage small) and re-encode as WebP (or JPEG where WebP isn't supported). */
async function prepare(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`"${file.name}" isn't a picture this browser can open.`) })
  const scale = Math.min(1, MAX_W / bitmap.width, MAX_H / bitmap.height)
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const encode = (type: string) => new Promise<Blob | null>(r => canvas.toBlob(r, type, 0.9))
  const webp = await encode('image/webp')
  const blob = webp && webp.type === 'image/webp' ? webp : await encode('image/jpeg')
  if (!blob) throw new Error(`Couldn't read "${file.name}".`)
  return blob
}

export async function addUserWallpapers(files: File[]): Promise<string[]> {
  const ids: string[] = []
  for (const file of files) {
    if (!file.type.startsWith('image/')) throw new Error(`"${file.name}" isn't a picture.`)
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`"${file.name}" is over ${MAX_UPLOAD_MB} MB.`)
    const blob = await prepare(file)
    const id = `${USER_PREFIX}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
    const name = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'My wallpaper'
    await withStore('readwrite', s => s.put({ id, name, blob, added: Date.now() } satisfies StoredWallpaper))
    ids.push(id)
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
  return ids
}

export async function deleteUserWallpaper(id: string) {
  await withStore('readwrite', s => s.delete(id))
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** The visitor's uploads, newest first, as object URLs. `ready` is false until storage has been read. */
export function useUserWallpapers(): { list: UserWallpaper[]; ready: boolean } {
  const [state, setState] = useState<{ list: UserWallpaper[]; ready: boolean }>({ list: [], ready: false })
  useEffect(() => {
    let live = true
    let urls: string[] = []
    const load = async () => {
      let rows: StoredWallpaper[] = []
      try { rows = await withStore<StoredWallpaper[]>('readonly', s => s.getAll() as IDBRequest<StoredWallpaper[]>) } catch { /* no storage */ }
      if (!live) return
      urls.forEach(URL.revokeObjectURL)
      const list = rows.sort((a, b) => b.added - a.added).map(r => ({ id: r.id, name: r.name, url: URL.createObjectURL(r.blob) }))
      urls = list.map(l => l.url)
      setState({ list, ready: true })
    }
    load()
    window.addEventListener(CHANGE_EVENT, load)
    return () => { live = false; window.removeEventListener(CHANGE_EVENT, load); urls.forEach(URL.revokeObjectURL) }
  }, [])
  return state
}
