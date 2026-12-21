// A browser File has no usable absolute path. Keep read-only handles when
// available, otherwise store the selected bytes locally, outside localStorage.
let database
function openDB() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const req = indexedDB.open('stillframe.recent', 1)
      req.onupgradeneeded = () =>
        req.result.createObjectStore('files', { keyPath: 'id' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return database
}
async function transaction(mode, action) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode)
    const req = action(tx.objectStore('files'))
    tx.oncomplete = () => resolve(req?.result)
    tx.onabort = () => reject(tx.error)
  })
}
export async function recentFiles() {
  const files = await transaction('readonly', (store) => store.getAll())
  return files.sort((a, b) => b.opened - a.opened)
}
export function forgetFile(id) {
  return transaction('readwrite', (store) => store.delete(id))
}
export async function rememberFile(file, handle, previous) {
  const files = await recentFiles()
  let match = previous
  if (!match) {
    for (const item of files) {
      if (handle && item.handle) {
        if (await handle.isSameEntry(item.handle)) {
          match = item
          break
        }
      } else if (
        item.name === file.name &&
        item.size === file.size &&
        item.modified === file.lastModified
      ) {
        match = item
        break
      }
    }
  }
  const entry = {
    id: match?.id || crypto.randomUUID(),
    name: file.name,
    size: file.size,
    modified: file.lastModified,
    opened: Date.now(),
  }
  // A handle may require a new user gesture after restarting the browser.
  // Keep a fallback for each recent original while browser quota permits.
  if (handle) entry.handle = handle
  try {
    const copy = previous?.copy || new Blob([await file.arrayBuffer()])
    if (handle) entry.resume = copy
    else entry.copy = copy
    await storeRecent(entry)
  } catch (error) {
    if (!handle) throw error
    delete entry.resume
    await storeRecent(entry)
  }
  return entry.id
}

function storeRecent(entry) {
  return transaction('readwrite', (store) => {
    store.put(entry)
    const req = store.getAll()
    req.onsuccess = () => {
      const items = req.result.sort((a, b) => b.opened - a.opened)
      for (const old of items.slice(10)) store.delete(old.id)
    }
  })
}

export async function resumeFile(item) {
  const copy = item.copy || item.resume
  if (copy) return new File([copy], item.name, { lastModified: item.modified })
  if (
    item.handle &&
    (await item.handle.queryPermission({ mode: 'read' })) === 'granted'
  ) {
    const file = await item.handle.getFile()
    if (file.lastModified === item.modified && file.size === item.size)
      return file
  }
  throw Error('Select ' + item.name + ' in Recent files to reopen it.')
}

async function readOriginal(handle) {
  const read = { mode: 'read' }
  if (
    handle.queryPermission &&
    (await handle.queryPermission(read)) !== 'granted'
  ) {
    if (
      !handle.requestPermission ||
      (await handle.requestPermission(read)) !== 'granted'
    )
      throw Error('Read access is unavailable.')
  }
  const file = await handle.getFile()
  // Check that the backing file is still readable before submitting it.
  await file.slice(0, 8).arrayBuffer()
  return file
}

export async function reopen(item) {
  if (item.handle) {
    let timer
    try {
      const expired = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('File access timed out.')), 15000)
      })
      const file = await Promise.race([readOriginal(item.handle), expired])
      return { file, fallback: false }
    } catch (error) {
      if (!item.resume && !item.copy) throw error
    } finally {
      clearTimeout(timer)
    }
  }
  const copy = item.copy || item.resume
  if (!copy?.size) throw Error('No saved copy is available.')
  return {
    file: new File([copy], item.name, { lastModified: item.modified }),
    fallback: !!item.handle,
  }
}

export async function pickScene(extension, input, load) {
  input.accept = extension
  if (window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [
          {
            description: extension === '.glb' ? 'GLB scene' : 'Blender scene',
            accept: { 'application/octet-stream': [extension] },
          },
        ],
        excludeAcceptAllOption: true,
      })
      const file = await handle.getFile()
      return load(file, handle)
    } catch (error) {
      if (error.name === 'AbortError') return
    }
  }
  input.click()
}
