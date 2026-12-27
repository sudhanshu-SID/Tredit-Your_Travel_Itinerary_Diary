import { useConfirm } from '../common/confirmContext'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useEditorDraft } from '../../store/useEditorDraft'
import { useStore } from '../../store/useStore'

function RenameDiary({ trip, onClose }) {
  const confirm = useConfirm()
  const change = useStore((state) => state.change)
  const { draft, update, ready, error, clear } = useEditorDraft('rename:'+trip.id, () => ({title:trip.title,destination:trip.destination,initialRevision:trip.revision}))
  const {title,destination,initialRevision}=draft
  const [busy, setBusy] = useState(false)

  async function save(event) {
    event.preventDefault()
    if (initialRevision !== trip.revision &&
      !await confirm({title:'Save trip details?',description:'This diary changed while you were editing. Your changes replace its current details.',confirmLabel:'Save changes'})) return
    setBusy(true)
    const saved = await change('/trips/' + trip.id, 'PATCH', { title, destination }, 'Diary updated.')
    setBusy(false)
    if (saved) { await clear(); onClose() }
  }

  return (
    <form onSubmit={save} className="journal-panel space-y-3 rounded-2xl bg-surface-container-low p-4">
      <p role="status" className="text-sm text-on-surface-variant">{error || (ready?"Unfinished details are saved on this device.":"Opening your draft...")}</p>
      <fieldset disabled={!ready || busy} className="space-y-3">
      <label className="block text-sm font-semibold">
        Trip name
        <input required maxLength={120} value={title} onChange={(event) => update("title",event.target.value)} className="mt-1 block w-full rounded-md" />
      </label>
      <label className="block text-sm font-semibold">
        Destination
        <input required maxLength={160} value={destination} onChange={(event) => update("destination",event.target.value)} className="mt-1 block w-full rounded-md" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="action" disabled={busy || !title.trim() || !destination.trim()}>Save changes</button>
        <button type="button" className="action" onClick={onClose} disabled={busy}>Close editor</button>
        <button type="button" className="action" onClick={async()=>{if(await confirm({title:"Discard details draft?",description:"Your unfinished edits will be removed.",confirmLabel:"Discard draft",danger:true})){await clear();onClose()}}}>Discard draft</button>
      </div>
      </fieldset>
    </form>
  )
}

export default function DiaryManagement({ trip }) {
  const { change, pauseRecording } = useStore()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const [busy, setBusy] = useState(false)
  const active = trip.status === 'active'
  const draft = trip.status === 'draft'
  const base = '/trips/' + trip.id

  async function remove(keepEntries) {
    setBusy(true)
    if (active) pauseRecording()
    const saved = keepEntries
      ? await change(base + '/finish', 'POST', {}, 'Trip saved to My trips.')
      : await change(base, 'DELETE', undefined, draft ? 'Plan discarded.' : 'Diary deleted.')
    setBusy(false)
    if (saved) navigate(draft ? '/ledger?tab=future' : '/ledger')
  }

  return (
    <section aria-label="Manage your diary" className="my-5 space-y-3">
      <div className="flex flex-wrap gap-2">
        <button className="action" aria-expanded={editing} onClick={() => setEditing(!editing)}>Edit trip details</button>
        <button className="action text-error" aria-expanded={confirmRemoval} onClick={() => setConfirmRemoval(!confirmRemoval)}>
          {active ? 'Cancel trip' : draft ? 'Discard plan' : 'Delete diary'}
        </button>
      </div>
      {editing && <RenameDiary trip={trip} onClose={() => setEditing(false)} />}
      {confirmRemoval && (
        <section className="confirm-panel space-y-3" aria-label="Confirm diary removal">
          <h2 className="font-bold">{active ? 'End this trip early?' : draft ? 'Discard this plan?' : 'Permanently delete this diary?'}</h2>
          <p className="text-sm text-on-surface-variant">
            {active ? 'Keep your entries in My trips or permanently discard this trip.' : 'Your entries, photos and sharing access will be removed.'}
          </p>
          {trip.visibility === 'published' && (
            <p className="text-sm text-on-surface-variant">Helpful votes and bookmarks will also be removed. Existing attributed copies remain with their travellers.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {active && <button className="action" disabled={busy} onClick={() => remove(true)}>Keep entries</button>}
            <button className="action text-error" disabled={busy} onClick={() => remove(false)}>
              {active || draft ? 'Discard permanently' : 'Delete permanently'}
            </button>
            <button className="action" disabled={busy} onClick={() => setConfirmRemoval(false)}>Go back</button>
          </div>
        </section>
      )}
    </section>
  )
}
