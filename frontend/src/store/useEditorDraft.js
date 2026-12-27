import { useEffect, useRef, useState } from 'react'
import { useStore } from './useStore'
import { readEditor, writeEditor, deleteEditor } from './offlineStorage'

/** Preserve unfinished form values in the same account-scoped store as diary entries. */
export function useEditorDraft(key, initial) {
  const owner = useStore(state => state.user.id)
  const [draft, setDraft] = useState(initial)
  const current = useRef(draft)
  const pending = useRef(Promise.resolve())
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    readEditor(owner, key).then(saved => {
      if (!active) return
      if (saved) {
        current.current = saved
        setDraft(saved)
      }
      setReady(true)
    }).catch(() => {
      if (active) {
        setError('Draft storage is unavailable. Save your changes before leaving.')
        setReady(true)
      }
    })
    return () => { active = false }
  }, [owner, key])

  function reset(next) {
    current.current = next
    setDraft(next)
    pending.current = writeEditor(owner, key, next).then(() => setError('')).catch(() => {
      setError('Could not save this draft on your device. Save your changes before leaving.')
      if (useStore.getState().user?.id === owner) useStore.setState({notice:'Could not save your unfinished form on this device.'})
    })
  }

  function update(field, value) {
    reset({ ...current.current, [field]: value })
  }

  async function clear() {
    await pending.current
    try { await deleteEditor(owner, key) }
    catch { if (useStore.getState().user?.id === owner) useStore.setState({ notice: 'Saved, but the local form draft could not be removed.' }) }
  }

  return { draft, update, ready, error, clear, reset }
}
