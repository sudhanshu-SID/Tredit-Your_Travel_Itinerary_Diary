import { tipCategoryLabel } from '../../utils/tipCategories'
import { validCoordinate } from '../../utils/routeGeometry'

export default function SpotDrafts({ rows, onResume, onAdd }) {
  const ordered = [...rows].sort((a,b)=>(b.draft.createdAt || 0)-(a.draft.createdAt || 0))
  return <section aria-label="Spot drafts" className="rounded-xl border border-outline-variant/50 p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">Spot drafts ({ordered.length})</h2>
      {ordered.length > 0 && <button className="action" onClick={onAdd}>Pin another spot</button>}
    </div>
    <p className="mt-1 text-sm text-on-surface-variant">{ordered.length ? 'Newest first. Only you can see these drafts on this device.' : 'Pin a location and save it here to finish later.'}</p>
    <ol className="mt-2 max-h-64 divide-y divide-outline-variant/40 overflow-y-auto">
      {ordered.map(({key,draft})=><li key={key}>
        <button className="flex w-full items-center justify-between gap-4 rounded-md px-2 py-3 text-left hover:bg-surface-container-low" onClick={()=>onResume(key)}>
          <span className="min-w-0">
            <strong className="block truncate">{draft.title || draft.advice || (draft.category && tipCategoryLabel(draft.category)) || 'Untitled pin'}</strong>
            <span className="block text-sm text-on-surface-variant">{[draft.place, draft.category && tipCategoryLabel(draft.category),
              validCoordinate(draft.lat,draft.lng) && draft.lat.toFixed(5)+', '+draft.lng.toFixed(5)].filter(Boolean).join(' / ')}</span>
            <span className="text-xs text-on-surface-variant">{draft.createdAt ? new Date(draft.createdAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}) : 'Earlier draft'}</span>
          </span>
          <span className="shrink-0 text-sm font-bold text-primary">Finish draft</span>
        </button>
      </li>)}
    </ol>
  </section>
}
