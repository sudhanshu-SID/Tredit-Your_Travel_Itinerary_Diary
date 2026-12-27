const databaseName = 'tredit-offline-v1'
let connection

function database() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('accounts')
        request.result.createObjectStore('editors')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    }).catch((error) => {
      connection = undefined
      throw error
    })
  }
  return connection
}

async function read(store, key) {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, 'readonly').objectStore(store).get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function update(store, key, transform) {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    const records = tx.objectStore(store)
    let value
    let failure
    const request = records.get(key)
    request.onsuccess = () => {
      try {
        value = transform(request.result)
        if (value === undefined) records.delete(key)
        else records.put(value, key)
      } catch (error) {
        failure = error
        tx.abort()
      }
    }
    tx.oncomplete = () => resolve(value)
    tx.onabort = () => reject(failure || tx.error || new Error('Could not save local diary data.'))
    tx.onerror = () => reject(tx.error || new Error('Could not save local diary data.'))
  })
}

export const emptyJournal = (owner) => ({ owner, trips: [], pending: [], blocked: null })
export const readJournal = (id) => read('accounts', id)
export function updateJournal(owner, transform) {
  return update('accounts', owner.id, (current) => transform(current || emptyJournal(owner)))
}

const editorKey = (owner, key) => [owner, key]
export const readEditor = (owner, key) => read('editors', editorKey(owner, key))
export const writeEditor = (owner, key, draft) => update('editors', editorKey(owner, key), () => draft)
export const deleteEditor = (owner, key) => update('editors', editorKey(owner, key), () => undefined)
export async function listEditors(owner, prefix = '') {
  const db = await database()
  return new Promise((resolve, reject) => {
    const drafts = []
    const range = prefix
      ? IDBKeyRange.bound([owner,prefix], [owner,prefix+'\uffff'])
      : IDBKeyRange.lowerBound([owner])
    const cursor = db.transaction('editors').objectStore('editors').openCursor(range)
    cursor.onsuccess = () => {
      const record = cursor.result
      if (!record || record.key[0] !== owner) return resolve(drafts)
      drafts.push({ key: record.key[1], draft: record.value })
      record.continue()
    }
    cursor.onerror = () => reject(cursor.error)
  })
}

// The old browser marker remains a compatibility path and an offline fallback.
export function rememberedWelcome(owner) {
  try { return localStorage.getItem('tredit-welcome-' + owner) === '1' }
  catch { return false }
}
export function rememberWelcome(owner) {
  try { localStorage.setItem('tredit-welcome-' + owner, '1') }
  catch { /* The account journal also stores this preference. */ }
}

const accountMarker = 'tredit-offline-account'
export const signOutMarker = 'tredit-signout-pending'
export const rememberedAccount = () => localStorage.getItem(signOutMarker) === '1' ? null : localStorage.getItem(accountMarker)
export const rememberAccount = (id) => {
  if (localStorage.getItem(signOutMarker) !== '1') localStorage.setItem(accountMarker, id)
}
export const forgetAccount = () => localStorage.removeItem(accountMarker)

export async function storageWarning() {
  if (!navigator.storage?.estimate) return ''
  try {
    const { usage = 0, quota = Infinity } = await navigator.storage.estimate()
    if (quota - usage < 20_000_000 || usage / quota > 0.9)
      return 'Device storage is running low. Sync queued photos or free some space.'
  } catch {
    // The estimate is optional. The database transaction still detects quota errors.
  }
  return ''
}

export const deleteAccountMarker = 'tredit-delete-account'
export async function eraseLocalAccount(owner) {
  const db = await database()
  await new Promise((resolve,reject)=>{
    const tx = db.transaction(['accounts','editors'],'readwrite')
    tx.objectStore('accounts').delete(owner)
    const cursor=tx.objectStore('editors').openCursor(IDBKeyRange.lowerBound([owner]))
    cursor.onsuccess=()=>{
      const record=cursor.result
      if(!record || record.key[0]!==owner) return
      record.delete()
      record.continue()
    }
    tx.oncomplete=resolve
    tx.onabort=()=>reject(tx.error || new Error('Could not remove local records.'))
  })
  if(rememberedAccount()===owner)forgetAccount()
  localStorage.removeItem('tredit-welcome-'+owner)
}
