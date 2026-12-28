import { CloudCheck } from 'lucide-react'
import { useConfirm } from '../common/confirmContext'
import { useStore } from '../../store/useStore'
import { useAuthActions } from './authActions'

const labels = {
  saved: 'Diary synced',
  pending: 'Saved on this device',
  syncing: 'Syncing your diary…',
  offline: 'Offline · saved on device',
  failed: 'Sync needs attention',
  conflict: 'Review conflicting changes',
}

export default function SyncStatus() {
  const confirm = useConfirm()
  const { pendingCount, pendingPhotos, syncStatus, syncError, blocked, storageNotice, reconnect, exportDraft, resolveConflict, retryConflict, spotQueue } = useStore()
  const { connect } = useAuthActions()
  async function syncNow() {
    if (connect) return connect()
    await reconnect()
    const state = useStore.getState()
    if (state.syncStatus === 'saved' && !state.spotQueue.length) useStore.setState({notice:'Your diary is up to date.'})
  }
  const attention = ['conflict', 'failed', 'offline'].includes(syncStatus)
  const synced = syncStatus === 'saved' && !pendingCount && !spotQueue.length && !storageNotice && !blocked && !syncError
  return (
    <details data-synced={synced} className="fixed left-3 bottom-24 lg:left-32 lg:bottom-6 z-[1000] max-w-[min(22rem,80vw)] max-h-[65dvh] overflow-y-auto rounded-xl border border-outline-variant/40 bg-surface text-on-surface shadow-lg">
      <summary className="cursor-pointer px-3 py-2 text-xs font-semibold" >
        {synced && <CloudCheck size={18} aria-hidden="true" />}
        <span role="status" className={attention ? 'text-secondary' : 'text-primary'}>{labels[syncStatus]}</span>
        {pendingCount > 0 && <span className="ml-2">{pendingCount} pending</span>}{spotQueue.length > 0 && <span className="ml-2">{spotQueue.length} map {spotQueue.length === 1 ? 'spot' : 'spots'} saved</span>}
        {storageNotice && <span className="ml-2 text-secondary">Storage low</span>}
      </summary>
      <div className="space-y-2 px-3 pb-3 text-sm">
        {pendingPhotos > 0 && <p>{pendingPhotos} photo {pendingPhotos === 1 ? 'upload' : 'uploads'} queued.</p>}
        {storageNotice && <p role="alert">{storageNotice}</p>}
        {syncError && <p role="alert">{syncError}</p>}
        {syncStatus === 'offline' && <p>Keep recording and adding entries. New changes will sync when your account reconnects.</p>}
        {blocked ? (
          <>
            <p>Your pending edits are preserved. Download a private copy before resolving the conflict.</p>
            <div className="flex flex-wrap gap-2">
              <button className="action" onClick={() => void exportDraft()}>Download draft</button>
              {connect ? (
                <button className="action" disabled={!navigator.onLine} onClick={connect}>Reconnect account</button>
              ) : (
                <button className="action" disabled={!navigator.onLine} onClick={() => void retryConflict()}>Retry same changes</button>
              )}
              <button className="action" disabled={Boolean(connect) || !navigator.onLine} onClick={async () => {
                if (await confirm({title:'Apply pending changes?',description:'This may replace changes made on another device.',confirmLabel:'Apply changes',danger:true}))
                  void resolveConflict(true)
              }}>Apply to latest diary</button>
              <button className="action text-error" disabled={Boolean(connect) || !navigator.onLine} onClick={async () => {
                if (await confirm({title:'Use server version?',description:'Pending changes for this diary will be discarded. Download your draft first to keep a copy.',confirmLabel:'Discard changes',danger:true}))
                  void resolveConflict(false)
              }}>Use server version</button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button className="action" disabled={syncStatus === 'syncing' || !navigator.onLine} onClick={syncNow}>{syncStatus === 'syncing' ? 'Syncing...' : connect && navigator.onLine ? 'Reconnect account' : 'Sync now'}</button>
            <button className="action" onClick={() => void exportDraft()}>Download local drafts</button>
          </div>
        )}
      </div>
    </details>
  )
}
