import { useState } from 'react'
import { preparePhoto } from '../../utils/preparePhoto'
import { Camera, LocateFixed, MapPin, X } from 'lucide-react'
import { tipCategories, tipCategoryLabel } from '../../utils/tipCategories'
import { validCoordinate } from '../../utils/routeGeometry'
import { specificLabel, specificLabels } from '../../utils/spotPresentation'

export default function SpotEditor({ draft, editing, online, busy, nearby, onChange, onPick, onLocate, locating, onSave, onClose, onDiscard, onNearby }) {
  const selected = validCoordinate(draft.lat, draft.lng)
  const now = new Date()
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const inputClass = 'mt-1 block w-full min-w-0 rounded-md border-outline-variant/60 bg-surface-container-lowest text-sm text-on-surface'
  const complete = selected && draft.title.trim() && draft.place.trim() && draft.category && draft.advice.trim() && draft.publicLocation && (!draft.observedOn || draft.observedOn <= today || editing)

  const [photoBusy,setPhotoBusy]=useState(false)
  const [photoError,setPhotoError]=useState("")
  async function choosePhoto(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5_000_000) {
      event.target.setCustomValidity('Choose a JPEG, PNG or WebP under 5 MB.')
      event.target.reportValidity()
      event.target.value = ''
      event.target.setCustomValidity('')
      return
    }
    setPhotoBusy(true)
    setPhotoError('')
    try{onChange({photo:await preparePhoto(file),removePhoto:false})}
    catch(error){setPhotoError(error.message)}
    finally{setPhotoBusy(false)}
  }

  return (
    <section aria-labelledby="spot-editor-heading" className="space-y-4">
      {photoBusy&&<p role="status">Preparing photo...</p>}{photoError&&<p role="alert">{photoError}</p>}
      <div className="flex items-start justify-between gap-3">
        <div><h2 id="spot-editor-heading" className="text-xl font-extrabold">{editing ? 'Edit practical spot' : 'Add a practical spot'}</h2><p className="mt-1 text-sm text-on-surface-variant">{draft.sourcePinId ? 'Share only the location and helpful advice you choose from your diary.' : 'Choose a location now and finish the details later.'}</p></div>
        <button type="button" className="rounded-md p-2 text-on-surface-variant" aria-label="Save draft and close" onClick={onClose} disabled={photoBusy||busy}><X size={21} /></button>
      </div>
      <form aria-label="Practical spot details" className="journal-panel p-4 space-y-4" onSubmit={event => { event.preventDefault(); if (complete) onSave() }}>
        <div className="space-y-2 rounded-md border border-outline-variant/40 p-3">
          <p className="text-sm font-semibold">Pin location</p>
          {selected ? <p className="text-xs text-on-surface-variant">{draft.lat.toFixed(5)}, {draft.lng.toFixed(5)}</p> : <p className="text-xs text-on-surface-variant">Choose the exact place you want to share.</p>}
          <div className="flex flex-wrap gap-2"><button type="button" className="action gap-1.5" onClick={onPick}><MapPin size={15} />Choose on map</button><button type="button" className="action gap-1.5" disabled={locating} onClick={onLocate}><LocateFixed size={15} />{locating ? 'Locating…' : 'Use my location'}</button></div>
          <details><summary className="cursor-pointer text-xs text-primary">Enter coordinates manually</summary><div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs font-semibold">Latitude<input type="number" step="any" min={-90} max={90} value={draft.lat ?? ''} onChange={event => onChange({ lat: event.target.value === '' ? null : Number(event.target.value) })} className={inputClass} /></label>
            <label className="text-xs font-semibold">Longitude<input type="number" step="any" min={-180} max={180} value={draft.lng ?? ''} onChange={event => onChange({ lng: event.target.value === '' ? null : Number(event.target.value) })} className={inputClass} /></label>
          </div></details>
        </div>
        <label className="block text-sm font-semibold">Category<select required value={draft.category} onChange={event => onChange({ category: event.target.value })} className={inputClass}><option value="">Choose a category</option>{tipCategories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label className="block text-sm font-semibold">Useful advice or quick note<textarea required rows={2} maxLength={2000} value={draft.advice} onChange={event => onChange({ advice: event.target.value })} className={inputClass} placeholder="What can someone expect here, or what should they check?" /></label>
        {!editing && <div className="space-y-2 border-b border-outline-variant/40 pb-4">
          <button type="button" className="w-full rounded-md bg-primary py-3 font-bold text-white disabled:opacity-50" disabled={!selected || busy || photoBusy} onClick={onClose}>Save pin as draft</button>
          <p className="text-xs text-on-surface-variant">Private on this device. Category and note are optional for drafts.</p>
          <h3 className="pt-3 font-bold">Finish to publish</h3>
        </div>}
        <label className="block text-sm font-semibold">Spot name<input required maxLength={160} value={draft.title} onChange={event => onChange({ title: event.target.value })} className={inputClass} placeholder="Water refill near the bus stop" /></label>
        <label className="block text-sm font-semibold">Place or neighbourhood<input required maxLength={160} value={draft.place} onChange={event => onChange({ place: event.target.value })} className={inputClass} placeholder="Palolem, South Goa" /></label>
        {nearby.length > 0 && <section className="rounded-md bg-primary/5 p-3" aria-label="Similar nearby spots"><h3 className="text-sm font-bold">Similar spots nearby</h3><p className="mt-1 text-xs text-on-surface-variant">Check these before adding a new place. You can confirm or suggest a correction to an existing spot.</p><ul className="mt-2 space-y-2">{nearby.map(spot => <li key={spot.id}><button type="button" className="text-left text-sm font-semibold text-primary underline underline-offset-2" onClick={() => onNearby(spot)}>{spot.title} · {spot.place}</button><p className="text-xs text-on-surface-variant">{tipCategoryLabel(spot.category)}</p></li>)}</ul></section>}
        <label className="block text-sm font-semibold">{specificLabel(draft.category)} (optional)<textarea rows={2} maxLength={1500} value={draft.details} onChange={event => onChange({ details: event.target.value })} className={inputClass} placeholder={specificLabels[draft.category]?.[1] || 'Unknown until checked'} /></label>
        <label className="block text-sm font-semibold">Date observed (optional)<input type="date" max={today} value={draft.observedOn || ''} onChange={event => onChange({ observedOn: event.target.value })} className={inputClass} /></label>
        <label className="block text-sm font-semibold"><Camera size={17} className="mr-1 inline" aria-hidden="true" /> Photo (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} className="mt-2 block w-full text-xs" /></label>
        {draft.photo && <img src={draft.photo} alt="Photo selected for this spot" className="max-h-36 max-w-full rounded-md object-contain" />}
        {(draft.photo || (editing && draft.hasPhoto && !draft.removePhoto)) && <button type="button" className="text-xs font-semibold text-secondary" onClick={() => onChange({ photo: null, removePhoto: true })}>Remove photo</button>}
        <label className="flex items-start gap-3 rounded-md border border-outline-variant/40 p-3 text-sm"><input type="checkbox" checked={draft.publicLocation} onChange={event => onChange({ publicLocation: event.target.checked })} className="mt-1 shrink-0" /><span>I want to share this exact map point, advice and selected photo publicly with fellow travellers.</span></label>
        <button type="submit" className="w-full rounded-md bg-primary px-4 py-3 font-bold text-white disabled:opacity-50" disabled={photoBusy||busy || !complete || (editing && !online)}>{busy ? 'Saving…' : editing ? 'Save changes' : online ? 'Publish spot' : 'Save for publishing when connected'}</button>
        <div className="flex flex-wrap justify-between gap-2"><button type="button" className="text-sm font-semibold text-primary underline underline-offset-4" disabled={photoBusy||busy} onClick={onClose}>{editing ? 'Cancel edit' : 'Save draft and close'}</button>{!editing && <button type="button" className="text-sm font-semibold text-secondary" disabled={photoBusy||busy} onClick={onDiscard}>Discard draft</button>}</div>
      </form>
    </section>
  )
}
