import { useState } from 'react'
import { useStore } from '../../store/useStore'

export default function PinControls({ tripId, pin, first, last, onEdit }) {
  const change = useStore((state) => state.change)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const path = '/trips/' + tripId + '/pins/' + pin.id

  async function move(direction) {
    setBusy(true)
    await change(path + '/order', 'PUT', { direction })
    setBusy(false)
  }

  async function remove() {
    setBusy(true)
    const saved = await change(path, 'DELETE', undefined, 'Pin deleted.')
    setBusy(false)
    if (saved) setConfirmDelete(false)
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <button className="action" disabled={busy} onClick={onEdit}>Edit pin</button>
        <button className="action" aria-label={'Move ' + pin.title + ' up'} disabled={busy || first} onClick={() => move('up')}>↑ Up</button>
        <button className="action" aria-label={'Move ' + pin.title + ' down'} disabled={busy || last} onClick={() => move('down')}>↓ Down</button>
        <button className="action text-error" disabled={busy} aria-expanded={confirmDelete} onClick={() => setConfirmDelete(!confirmDelete)}>Delete pin</button>
      </div>
      {confirmDelete && (
        <div className="confirm-panel space-y-2">
          <p className="text-sm">Permanently delete this entry, its photo and any helpful votes?</p>
          <div className="flex gap-2">
            <button className="action text-error" disabled={busy} onClick={remove}>Delete entry</button>
            <button className="action" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep entry</button>
          </div>
        </div>
      )}
    </div>
  )
}
