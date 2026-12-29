import { destinationPhoto } from '../utils/destinationPhoto.js'
import { create } from 'zustand'
import { destinations } from './destinations.js'
import { pinPhotoUrl, stopPhotoUrl } from '../utils/pinPhotoUrl.js'
import { planEndDate } from '../utils/planDates.js'
import { normalizeRouteSamples, validCoordinate } from '../utils/routeGeometry.js'
import { TRACKING_MODES } from '../utils/routeTracking.js'
import { acknowledge, captureOperation, localTrips, mergeServer, mergeDiaryPage } from './diaryJournal.js'
import { readJournal, updateJournal, rememberAccount, rememberedAccount, storageWarning, listEditors, eraseLocalAccount, rememberedWelcome, rememberWelcome } from './offlineStorage.js'

async function request(path, method = 'GET', body, signal, ownerId) {
  const deadline = (body?.operation?.body?.photo || body?.photo) ? 90_000 : 25_000
  const timeout=AbortSignal.timeout?.(deadline)
  const requestSignal = signal && timeout && AbortSignal.any ? AbortSignal.any([signal,timeout]) : signal || timeout
  const response = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(ownerId ? { 'X-Tredit-Account': ownerId } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: requestSignal,
  })
  if (!response.ok) {
    const message = await response.json().catch(() => ({}))
    throw Object.assign(new Error(message.error || 'Could not reach your diary. Try again.'), { status: response.status, retryAfter: parseRetryAfter(response.headers.get('Retry-After')) })
  }
  if (response.headers.get('content-type')?.includes('application/json')) return response.json()
}

function parseRetryAfter(value) {
  if(!value)return 0
  const seconds=Number(value)
  return Number.isFinite(seconds)?Math.max(0,seconds*1000):Math.max(0,(Date.parse(value)||0)-Date.now())
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false
const initialSync = { pendingTripIds:[], pendingCount: 0, pendingPhotos: 0, syncStatus: 'saved', syncError: '', blocked: null, storageNotice: '' }
const connectionError = (error) => error.name === 'TypeError' || !error.status || error.status >= 500

export const useStore = create((set, get) => {
  let generation = 0
  let controller
  let verified = false
  let authenticatedSession = false
  let community = []
  let paging = false
  let accountScore = null
  let onboardingSupported = false
  let onboardingJob
  let onboardingRetryAt = 0
  let onboardingServerRetryAt = 0
  let syncJob
  let connectJob
  let remoteQueue = Promise.resolve()
  let retryAfter = 0
  let serverRetryUntil=0
  let retryDelay = 2000
  let channel
  let badgeRequest = 0
  let spotJob
  let spotRetryAfter = 0
  let spotServerRetryUntil=0

  function hydrate(journal, version) {
    if (!journal || version !== generation) return
    const owner = journal.owner
    const onboardingComplete = Boolean(journal.onboardingComplete || rememberedWelcome(owner.id) || (get().user?.id === owner.id && get().onboardingComplete))
    const own = localTrips(journal)
    const enriched = [...own, ...community].map(trip => {
      const photo = trip.coverPin || trip.pins.find(pin => pin.hasPhoto && pin.moderationState !== 'hidden')
      const planPhoto = trip.status === 'draft' && (trip.coverStop || trip.plannedStops?.find(stop => stop.hasPhoto))
      return {
        ...trip,
        coverImage: photo
          ? pinPhotoUrl(photo,true)
          : planPhoto ? stopPhotoUrl(planPhoto,true)
          : destinationPhoto(trip.destination),
      }
    })
    const activeTrip = enriched.find(t => t.createdByUserId === owner.id && t.status === 'active') || null
    const stopTracking = get().isRecording && activeTrip?.id !== get().activeTrip?.id
    set({
      trips: enriched,
      activeTrip,
      ...(stopTracking ? { isRecording: false, trackingStatus: 'paused', trackingAccuracy: null } : {}),
      user: {
        ...owner,
        treditScore: accountScore ?? journal.serverScore ?? own.reduce((sum, trip) => sum + trip.treditScore, journal.spotScore || 0),
        savedTrips: enriched.filter(trip => trip.saved).map(trip => trip.id),
      },
      ready: true,
      onboardingComplete,
      onboardingPending: onboardingComplete && !journal.onboardingSynced,
      pendingCount: journal.pending.length,
      pendingTripIds:[...new Set(journal.pending.map(op=>op.tripId))],
      pendingPhotos: journal.pending.filter(op => op.body.photo).length,
      blocked: journal.blocked,
      spotQueue: journal.spotQueue || [],
    })
  }

  async function saveJournal(owner, transform, version) {
    const journal = await updateJournal(owner, current => {
      if (version !== generation) throw new Error('The active account changed.')
      return transform(current)
    })
    hydrate(journal, version)
    channel?.postMessage({ account: owner.id })
    return journal
  }

  async function refresh(owner, version) {
    if (version !== generation) return
    const badgeVersion = ++badgeRequest
    let data
    try { data=await request('/session','GET',undefined,controller.signal,owner.id) }
    catch(error) {
      // Transitional compatibility with an older server or saved development fixture.
      if(error.status!==404) throw error
      data=await request('/state','GET',undefined,controller.signal,owner.id)
    }
    if (version !== generation) return
    const {trips,viewerId,unreadHelpful,isModerator,spotScore,score}=data
    if (viewerId !== owner.id) throw Object.assign(new Error('The active account changed. Sign in again.'), { status: 403 })
    paging=Boolean(data.paging)
    onboardingSupported = typeof data.onboardingComplete === 'boolean'
    if(data.onboardingComplete)rememberWelcome(owner.id)
    accountScore=Number.isInteger(score)?score:null
    community = trips.filter(trip => trip.createdByUserId !== owner.id)
    const oldActive=paging&&Object.hasOwn(data,'activeId')?(await readJournal(owner.id))?.trips.find(trip=>trip.status==='active'&&trip.id!==data.activeId):null
    let endedId=null
    if(oldActive){
      try{
        const detail=await request('/trips/'+oldActive.id+'/detail','GET',undefined,controller.signal,owner.id)
        const index=trips.findIndex(trip=>trip.id===detail.id)
        if(index>=0)trips[index]=detail
        else trips.push(detail)
      }catch(error){if(error.status===404)endedId=oldActive.id;else throw error}
    }
    if(version!==generation)return
    await saveJournal(owner, journal => {
      const merged=paging?mergeDiaryPage(journal,trips,owner):mergeServer(journal,trips,owner)
      const complete = Boolean(data.onboardingComplete || journal.onboardingComplete || rememberedWelcome(owner.id))
      return {...merged,onboardingComplete:complete,onboardingSynced:onboardingSupported?data.onboardingComplete:Boolean(journal.onboardingSynced),trips:endedId&&!merged.pending.some(op=>op.tripId===endedId)?merged.trips.filter(trip=>trip.id!==endedId):merged.trips,spotScore:spotScore||0,serverScore:Number.isInteger(score)?score:undefined}
    },version)
    if(version===generation)set({paging,isModerator:Boolean(isModerator),...(badgeVersion===badgeRequest?{unreadHelpful:unreadHelpful||0}:{})})
  }

  function syncOnboarding(force = false) {
    const owner = get().user
    const version = generation
    if (!owner || !verified || offline() || !onboardingSupported || !get().onboardingPending ||
        Date.now() < onboardingServerRetryAt || (!force && Date.now() < onboardingRetryAt)) return Promise.resolve(false)
    if (onboardingJob?.version === version) return onboardingJob.promise
    const job = { version }
    job.promise = (async () => {
      try {
        const result = await request('/me/onboarding', 'PUT', {}, controller.signal, owner.id)
        if (version !== generation) return false
        if (result?.viewerId !== owner.id || result.onboardingComplete !== true) throw new Error('Could not save welcome preference.')
        rememberWelcome(owner.id)
        await saveJournal(owner, journal => ({ ...journal, onboardingComplete: true, onboardingSynced: true }), version)
        onboardingRetryAt = 0
        onboardingServerRetryAt = 0
        return true
      } catch (error) {
        if (version === generation) {
          onboardingRetryAt = Date.now() + 10_000
          if (error.retryAfter) onboardingServerRetryAt = Date.now() + error.retryAfter
        }
        return false
      }
    })().finally(() => {
      if (onboardingJob === job) onboardingJob = undefined
    })
    onboardingJob = job
    return job.promise
  }

  async function acceptDiaries(owner,version,records) {
    if(version!==generation)return
    const foreign=new Map(community.map(trip=>[trip.id,trip]))
    for(const trip of records.filter(trip=>trip.createdByUserId!==owner.id)) {
      const old=foreign.get(trip.id)
      foreign.set(trip.id,trip.summary&&old&&!old.summary&&old.revision===trip.revision?{...old,saved:trip.saved,following:trip.following}:trip)
    }
    community=[...foreign.values()]
    // Cache own account data only.
    if(records.some(trip=>trip.createdByUserId===owner.id)) await saveJournal(owner,journal=>mergeDiaryPage(journal,records,owner),version)
    else hydrate(await readJournal(owner.id),version)
  }

  async function loadDiary(id) {
    const owner=get().user, version=generation
    if(!owner||!verified||offline())return null
    const local=get().trips.find(trip=>trip.id===id && trip.createdByUserId===owner.id)
    if(local?.revision===null)return local
    if(!paging){await refresh(owner,version);return get().trips.find(trip=>trip.id===id)||null}
    try {
      const record=await request('/trips/'+encodeURIComponent(id)+'/detail','GET',undefined,controller.signal,owner.id)
      if(version!==generation)return null
      await acceptDiaries(owner,version,[record])
      return get().trips.find(trip=>trip.id===id)||null
    } catch(error) {
      if(version!==generation)return null
      if(error.status===404){
        community=community.filter(trip=>trip.id!==id)
        await saveJournal(owner,journal=>journal.pending.some(op=>op.tripId===id)?journal:{...journal,trips:journal.trips.filter(trip=>trip.id!==id)},version)
      }
      throw error
    }
  }

  async function loadDiaryPage(filters,signal) {
    const owner=get().user, version=generation
    if(!owner||!verified||offline()||!paging)return null
    const result=await loadDiscoveryData('/diaries?'+new URLSearchParams(filters),signal)
    if(version!==generation||signal?.aborted||!result)return null
    // Do not retain every read-only search result in the global store.
    const own=result.trips.filter(trip=>trip.createdByUserId===owner.id)
    if(own.length)await acceptDiaries(owner,version,own)
    return result
  }

  async function refreshAffected(path,body,result,owner,version) {
    if(!paging)return refresh(owner,version)
    const parts=path.split('/').filter(Boolean)
    const tripId=parts[0]==='trips'?parts[2]==='import'?result?.id:parts[1]:parts[0]==='share-links'?result?.id:body?.tripId
    if(parts[0]==='trips'&&parts[2]==='bookmark') {
      // The write already checked access; update this card without downloading pins.
      community=community.map(trip=>trip.id===tripId?{...trip,saved:body.enabled}:trip)
      await saveJournal(owner,journal=>({...journal,trips:journal.trips.map(trip=>trip.id===tripId?{...trip,saved:body.enabled}:trip)}),version)
    } else if(parts[0]==='follows') {
      community=community.map(trip=>trip.createdByUserId===parts[1]?{...trip,following:body.enabled}:trip)
      hydrate(await readJournal(owner.id),version)
    } else if(tripId) {
      await loadDiary(tripId)
      if(parts[2]==='visibility')void recognitionRequest('/recognition/score').catch(()=>{})
    } else if(parts[0]==='pins') {
      const trip=get().trips.find(trip=>trip.pins.some(pin=>pin.id===parts[1]))
      if(trip)await loadDiary(trip.id)
    } else {
      // Safety decisions may revoke arbitrary previously visible diary access.
      community=[]
      await refresh(owner,version)
    }
    if(version===generation)set(state=>({diaryDataVersion:state.diaryDataVersion+1}))
  }

  async function loadReviewData(path) {
    const owner = get().user
    const version = generation
    if (!owner || offline() || !verified) return null
    const result = await request(path, 'GET', undefined, controller.signal, owner.id)
    if (version !== generation || offline()) return null
    if (result.viewerId !== owner.id) throw new Error('The active account changed.')
    return result
  }

  async function loadDiscoveryData(path, signal) {
    const owner = get().user
    const version = generation
    if (!owner || offline() || !verified) return null
    const requestSignal = signal && AbortSignal.any ? AbortSignal.any([controller.signal, signal]) : controller.signal
    const result = await request(path, 'GET', undefined, requestSignal, owner.id)
    if (version !== generation || offline()) return null
    return result
  }

  function syncSpots(force = false) {
    const owner = get().user
    const version = generation
    if (!owner || !verified || offline() || Date.now()<spotServerRetryUntil || (!force && Date.now() < spotRetryAfter)) return Promise.resolve(false)
    if (spotJob?.version === version) return spotJob.promise
    const job = { version }
    const work = async () => {
      while (version === generation && verified && !offline()) {
        const journal = await readJournal(owner.id)
        const item = (journal?.spotQueue || []).find(draft => {
          if (draft.error) return false
          // A pin captured offline must reach the server before its linked public spot.
          const sourceId = draft.body.sourcePinId
          return !sourceId || !journal.pending.length || journal.trips.some(trip => trip.pins?.some(pin => pin.id === sourceId))
        })
        if (!item) return true
        set({ syncingSpotId: item.id })
        try {
          await request('/spots', 'POST', item.body, controller.signal, owner.id)
          if (version !== generation) return false
          await saveJournal(owner, current => ({ ...current, spotQueue: (current.spotQueue || []).filter(draft => draft.id !== item.id) }), version)
          if (version !== generation) return false
          set({ spotSyncError: '', notice: 'Community spot published.' })
          spotRetryAfter = 0
        } catch (error) {
          if (version !== generation) return false
          if (connectionError(error) || error.status === 429 || error.status === 401 || error.status === 403) {
            spotRetryAfter = Date.now() + Math.max(30_000,error.retryAfter||0)
            if(error.retryAfter)spotServerRetryUntil=Date.now()+error.retryAfter
            set({ spotSyncError: 'Spot saved on this device. Reconnect to publish it.' })
            return false
          }
          await saveJournal(owner, current => ({ ...current, spotQueue: (current.spotQueue || []).map(draft => draft.id === item.id ? { ...draft, error: error.message } : draft) }), version)
        } finally {
          if (version === generation) set({ syncingSpotId: null })
        }
      }
      return false
    }
    job.promise = (navigator.locks ? navigator.locks.request('tredit-spots-' + owner.id, work) : work()).catch(error => {
      if (version === generation) set({ spotSyncError: error.message })
      return false
    }).finally(() => {
      if (spotJob === job) spotJob = undefined
    })
    spotJob = job
    return job.promise
  }

  async function recognitionRequest(path, method = 'GET') {
    const owner = get().user
    const version = generation
    if (!owner || offline() || !verified) return null
    const badgeVersion = ++badgeRequest
    const result = await request(path, method, undefined, controller.signal, owner.id)
    if (version !== generation || offline()) return null
    if (result && result.viewerId !== owner.id) throw new Error('The active account changed.')
    if(result&&Number.isInteger(result.score)&&badgeVersion===badgeRequest){
      const changed=accountScore!==result.score
      accountScore=result.score
      if(changed&&paging)await saveJournal(owner,journal=>({...journal,serverScore:result.score}),version)
    }
    if (result && badgeVersion === badgeRequest) set(state => ({
      unreadHelpful: result.unread || 0,
      ...(Number.isInteger(result.score) && !state.pendingCount ? { user: { ...state.user, treditScore: result.score } } : {}),
    }))
    return result
  }

  async function runSync(owner, version) {
    if (version !== generation) return false
    if (offline() || !verified) {
      set({ syncStatus: offline() ? 'offline' : 'pending' })
      return false
    }
    let journal
    if (!get().blocked) set({syncStatus:'syncing',syncError:''})
    let needsRefresh
    const changedTrips=new Set()
    let scoreChanged=false
    try {
      journal = await readJournal(owner.id)
      needsRefresh = !journal?.pending.length
      while (version === generation && verified && !offline() && journal?.pending.length) {
        if (journal.blocked) {
          set({ syncStatus: 'conflict', syncError: journal.blocked.message })
          return false
        }
        const op = journal.pending[0]
        if (op.kind !== 'route') changedTrips.add(op.tripId)
        const baseline = journal.trips.find(trip => trip.id === op.tripId)
        if(op.kind!=='route'&&baseline?.visibility==='published')scoreChanged=true
        set({ syncStatus: 'syncing', syncError: '' })
        try {
          const batch=[]
          if(paging&&op.kind==='route'&&baseline?.revision){
            for(const point of journal.pending){
              if(point.kind!=='route'||point.tripId!==op.tripId||batch.length===50)break
              batch.push(point)
            }
          }
          if(batch.length>1){
            const {results}=await request('/sync/route-batch','POST',{ownerId:owner.id,expectedRevision:baseline.revision,operations:batch},controller.signal,owner.id)
            if(!Array.isArray(results)||results.length!==batch.length)throw new Error('Invalid route sync response.')
            if(version!==generation)return false
            journal=await saveJournal(owner,current=>batch.reduce((next,point,i)=>acknowledge(next,point,results[i]),current),version)
          }else{
            const result = await request('/sync', 'POST', {
              ownerId: owner.id,
              operation: { ...op, expectedRevision: ['create', 'plan-create'].includes(op.kind) ? null : baseline?.revision ?? null },
            }, controller.signal, owner.id)
            if (version !== generation) return false
            journal = await saveJournal(owner, current => acknowledge(current, op, result), version)
          }
          retryDelay = 2000
          retryAfter = 0
        } catch (error) {
          if (version !== generation) return false
          if (error.status === 409 || error.status === 400 || error.status === 404) {
            journal = await saveJournal(owner, current => current.pending[0]?.id === op.id
              ? { ...current, blocked: { operationId: op.id, tripId: op.tripId, status: error.status, message: error.message } }
              : current, version)
            if (journal.blocked) set({ syncStatus: 'conflict', syncError: error.message })
            return false
          }
          retryAfter = Date.now() + Math.max(retryDelay,error.retryAfter||0)
          if(error.retryAfter)serverRetryUntil=Date.now()+error.retryAfter
          retryDelay = Math.min(retryDelay * 2, 60_000)
          set({
            syncStatus: offline() ? 'offline' : 'failed',
            syncError: error.status === 401 || error.status === 403
              ? 'Sign in with the original account to sync your saved changes.'
              : op.body.photo ? 'Photo upload or connection failed. Your photo is kept on this device.' : error.message,
          })
          return false
        }
      }
      if (version !== generation) return false
      if (offline()) {
        set({ syncStatus: 'offline' })
        return false
      }
      if (needsRefresh || !paging && changedTrips.size) await refresh(owner, version)
      else for(const id of changedTrips) {
        try { await loadDiary(id) } catch(error) { if(error.status!==404)throw error }
      }
      if(version===generation&&changedTrips.size){
        set(state=>({diaryDataVersion:state.diaryDataVersion+1}))
        if(paging&&scoreChanged)void recognitionRequest('/recognition/score').catch(()=>{})
      }
      if (version !== generation) return false
      const latest = await readJournal(owner.id)
      if (version !== generation) return false
      const storageNotice = needsRefresh || changedTrips.size ? await storageWarning() : get().storageNotice
      if (version !== generation) return false
      set({ syncStatus: latest?.pending.length ? 'pending' : 'saved', syncError: '', storageNotice })
      return !latest?.pending.length
    } catch (error) {
      if (version === generation) {
        retryAfter = Date.now() + Math.max(retryDelay,error.retryAfter||0)
        if(error.retryAfter)serverRetryUntil=Date.now()+error.retryAfter
        retryDelay = Math.min(retryDelay * 2, 60_000)
        set({ syncStatus: offline() ? 'offline' : 'failed', syncError: error.message })
      }
      return false
    }
  }

  function sync(force = false) {
    const owner = get().user
    const version = generation
    if (!owner || Date.now()<serverRetryUntil || (!force && Date.now() < retryAfter)) return Promise.resolve(false)
    if (syncJob?.version === version) return syncJob.promise
    const job = { version }
    const work = () => runSync(owner, version)
    // One tab at a time drains an account. Server receipts also protect browsers without Web Locks.
    job.promise = (typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('tredit-sync-' + owner.id, work)
      : work()
    ).catch(error => {
      if (version === generation) set({ syncStatus: 'failed', syncError: error.message })
      return false
    }).finally(() => {
      if (syncJob === job) syncJob = undefined
    })
    syncJob = job
    return job.promise
  }

  function connect(owner, version) {
    if (connectJob?.version === version) return connectJob.promise
    const job = { version }
    job.promise = (async () => {
      try {
        await request('/profile', 'POST', { name: owner.name, ownerId: owner.id }, controller.signal, owner.id)
        if (version !== generation) return
        await refresh(owner, version)
        if (version !== generation) return
        verified = true
        set({ accountVerified: true })
        rememberAccount(owner.id)
        void syncOnboarding(true)
        void loadDiscoveryData('/catalog?featured=1').then(rows => {
          if (version === generation && Array.isArray(rows)) set({ destinations: rows })
        }).catch(() => {})
        void get().refreshSavedEntries().catch(() => {})
        if (get().spotQueue.some(item => !item.error)) void syncSpots(true)
        if (get().pendingCount) void sync(true)
        else set({ syncStatus: 'saved', syncError: '' })
      } catch (error) {
        if (version !== generation) return
        if (error.status === 410) {
          get().reset()
          const deletionVersion=generation
          await eraseLocalAccount(owner.id).catch(()=>{})
          if(deletionVersion===generation)set({error:'This account is being deleted or is unavailable.'})
        } else if (get().ready && connectionError(error)) {
          retryAfter = Date.now() + 30_000
          set({ syncStatus: offline() ? 'offline' : 'failed', syncError: 'Cannot reach Tredit. Changes stay on this device. Retrying automatically.' })
        } else set({ error: error.message })
      }
    })().finally(() => {
      if (connectJob === job) connectJob = undefined
    })
    connectJob = job
    return job.promise
  }

  function change(path, method, body, message) {
    const owner = get().user
    const version = generation
    if (!owner) return Promise.resolve(false)
    const op = captureOperation(path, method, body)
    if (op) {
      return (async () => {
        try {
          const journal = await saveJournal(owner, current => {
            if (version !== generation) throw new Error('The account changed. Reopen your diary.')
            const trips = localTrips(current)
            const target = trips.find(trip => trip.id === op.tripId)
            const creating = ['create', 'plan-create'].includes(op.kind)
            if (['create', 'start'].includes(op.kind) && trips.some(trip => trip.status === 'active'))
              throw new Error('You already have an active trip.')
            if (!creating && !target)
              throw new Error('This diary is unavailable.')
            if(target?.summary)throw new Error('Open the full diary online before editing it.')
            if (op.kind === 'plan-create' && target) return current
            if (['plan-create', 'plan-schedule'].includes(op.kind)) {
              if (!Number.isInteger(op.body.planDays) || op.body.planDays < 1 || op.body.planDays > 3660)
                throw new Error('Choose a trip duration between 1 and 3660 days.')
              if (op.body.planStart && !planEndDate(op.body.planStart, op.body.planDays))
                throw new Error('Choose valid trip dates.')
              if (op.kind === 'plan-schedule' && target.plannedStops.some(stop => stop.day > op.body.planDays))
                throw new Error('Move or remove later stops before shortening your trip.')
            }
            if (['plan-schedule', 'stop-add', 'stop-edit', 'stop-delete', 'stop-order'].includes(op.kind) && target.status !== 'draft')
              throw new Error('The original itinerary is kept after departure.')
            if (op.kind.startsWith('stop-') && op.kind !== 'stop-add' && !target.plannedStops.some(stop => stop.id === op.stopId))
              throw new Error('This planned stop is no longer available.')
            if (['stop-add', 'stop-edit'].includes(op.kind) &&
              (!Number.isInteger(op.body.day) || op.body.day < 1 || op.body.day > target.planDays))
              throw new Error('Choose a day within your planned trip.')
            if (op.kind === 'stop-add' && target.plannedStops.some(stop => stop.id === op.stopId)) return current
            if (op.kind === 'stop-status' && !['active', 'archived'].includes(target.status))
              throw new Error('Start the trip before recording a visit.')
            if (op.kind === 'start' && target.status !== 'draft')
              throw new Error('This plan has already been started.')
            if (['pin-add', 'route', 'day', 'day-undo', 'finish'].includes(op.kind) && target.status !== 'active' && !(op.kind==='pin-add' && op.body.draftTime && target.status==='archived'))
              throw new Error('This trip is no longer active.')
            if (op.kind === 'day' && target.currentDay !== op.body.day)
              throw new Error('The next day is already open.')
            if (op.kind === 'day-undo' && (target.currentDay <= 1 || target.currentDay !== op.body.day))
              throw new Error('There is no previous diary day to restore.')
            if (op.kind === 'pin-add' && target.pins.some(pin => pin.id === op.pinId))
              return current
            if (op.kind === 'pin-add' && op.body.planStopId && !target.plannedStops.some(stop => stop.id === op.body.planStopId))
              throw new Error('This planned stop is no longer available.')
            if (['pin-edit', 'pin-delete', 'pin-order'].includes(op.kind) && !target.pins.some(pin => pin.id === op.pinId))
              throw new Error('This entry is no longer available.')
            return { ...current, pending: [...current.pending, op] }
          }, version)
          if (version !== generation) return false
          const storageNotice = op.kind === 'route' ? get().storageNotice : await storageWarning()
          if (version !== generation) return false
          set({
            syncStatus: journal.blocked ? 'conflict' : offline() ? 'offline' : 'pending',
            storageNotice,
            ...(message ? { notice: offline() || !verified ? 'Saved on this device. Sync when connected.' : message } : {}),
          })
          if (['create', 'plan-create'].includes(op.kind)) void navigator.storage?.persist?.().catch(() => {})
          if(op.kind!=='route')void sync()
          return true
        } catch (error) {
          if (version === generation) set({
            notice: error.name === 'QuotaExceededError'
              ? 'Device storage is full. Free space or remove the photo, then retry. Your editor stays open.'
              : error.message,
          })
          return false
        }
      })()
    }

    const perform = async () => {
      if (version !== generation) return false
      if (!verified || offline()) {
        set({ notice: 'Community actions need a connection. Your private diary is available offline.' })
        return false
      }
      if (get().pendingCount && !await sync(true)) {
        set({ notice: 'Sync your pending diary changes before sharing or publishing.' })
        return false
      }
      if (version !== generation) return false
      try {
        const result=await request(path, method, body, controller.signal, owner.id)
        await refreshAffected(path,body,result,owner,version)
        if (version === generation && message) set({ notice: message })
        return version === generation
      } catch (error) {
        if (version === generation) set({ notice: error.message })
        return false
      }
    }
    remoteQueue = remoteQueue.then(perform, perform)
    return remoteQueue
  }

  return {
    onboardingComplete:false, onboardingPending:false, paging:false, diaryDataVersion:0, user: null, trips: [], destinations, savedEntryIds: [], ready: false, accountVerified: false, isModerator: false, error: '', notice: '', unreadHelpful: 0, spotQueue: [], syncingSpotId: null, spotSyncError: '',
    activeTrip: null, isRecording: false, trackingMode: 'balanced', trackingStatus: 'paused', trackingAccuracy: null, ...initialSync,
    reset() {
      generation++
      badgeRequest++
      controller?.abort()
      controller = new AbortController()
      verified = false
      authenticatedSession = false
      community = []
      paging=false
      accountScore=null
      onboardingSupported=false
      onboardingRetryAt=0
      onboardingServerRetryAt=0
      retryAfter = 0
      retryDelay = 2000
      spotRetryAfter = 0
      serverRetryUntil=0
      spotServerRetryUntil=0
      set({ onboardingComplete:false,onboardingPending:false,paging:false,diaryDataVersion:0,user: null, trips: [], destinations, savedEntryIds: [], ready: false, accountVerified: false, isModerator: false, error: '', notice: '', unreadHelpful: 0, spotQueue: [], syncingSpotId: null, spotSyncError: '', activeTrip: null, isRecording: false,
        trackingMode: 'balanced', trackingStatus: 'paused', trackingAccuracy: null, ...initialSync })
    },
    async open(owner) {
      get().reset()
      const version = generation
      authenticatedSession = true
      try {
        const cached = await readJournal(owner.id)
        if (version !== generation) return
        if (cached) hydrate(cached, version)
        if (offline()) {
          if (!cached) throw new Error('Connect to the internet to open this account for the first time.')
          set({ syncStatus: 'offline' })
          return
        }
        await connect(owner, version)
      } catch (error) {
        if (version !== generation) return
        if (get().ready && connectionError(error)) set({ syncStatus: offline() ? 'offline' : 'failed', syncError: 'Cannot reach Tredit. Changes stay on this device. Retrying automatically.' })
        else set({ error: error.message })
      }
    },
    async openOffline(id) {
      get().reset()
      const version = generation
      if (!id || rememberedAccount() !== id) return
      try {
        const journal = await readJournal(id)
        if (journal && rememberedAccount() === id && version === generation) {
          hydrate(journal, version)
          set({ syncStatus: offline() ? 'offline' : 'pending' })
        } else if (version === generation) set({ error: 'No saved diary for this account.' })
      } catch (error) {
        if (version === generation) set({ error: error.message })
      }
    },
    sync,
    async completeOnboarding() {
      const owner = get().user
      const version = generation
      if (!owner) return false
      rememberWelcome(owner.id)
      set({ onboardingComplete: true, onboardingPending: true })
      try {
        await saveJournal(owner, journal => ({ ...journal, onboardingComplete: true }), version)
      } catch {
        if(version===generation)set({notice:'The welcome preference could not be saved to device storage.'})
      }
      if(version!==generation)return false
      await syncOnboarding(true)
      return true
    },
    async reconnect() {
      const owner = get().user
      if (!owner || offline() || !authenticatedSession) return
      if (!verified) {
        set({syncStatus:'syncing',syncError:''})
        return connect(owner, generation)
      }
      if (Date.now() < serverRetryUntil) {
        const seconds = Math.ceil((serverRetryUntil-Date.now())/1000)
        set({syncStatus:'failed',syncError:'Tredit is busy. Retry in '+seconds+' seconds.'})
        return false
      }
      await syncOnboarding(true)
      void syncSpots(true)
      return sync(true)
    },
    watchConnection() {
      const onOnline = () => void get().reconnect()
      const onOffline = async () => {
        ++badgeRequest
        const owner = get().user
        const version = generation
        community = []
        set({ syncStatus: 'offline', unreadHelpful: 0, isModerator: false })
        if (owner) {
          try { hydrate(await readJournal(owner.id), version) } catch { /* Keep the current view. */ }
        }
      }
      window.addEventListener('online', onOnline)
      window.addEventListener('offline', onOffline)
      const checkRecognition = () => {
        if (!document.hidden && verified && !offline()) void recognitionRequest('/recognition/unread').catch(() => {})
      }
      document.addEventListener('visibilitychange', checkRecognition)
      const recognitionTimer = setInterval(checkRecognition, 90_000)
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('tredit-offline-journal')
        channel.onmessage = async ({ data }) => {
          const owner = get().user
          const version = generation
          if (owner?.id === data.account) {
            try {
              hydrate(await readJournal(owner.id), version)
              if (version === generation && get().pendingCount) void sync()
              if (version === generation && get().onboardingPending) void syncOnboarding()
            } catch {
              // The current view remains usable if another tab's update cannot be read.
            }
          }
        }
      }
      const timer = setInterval(() => {
        if (authenticatedSession && !verified && get().ready && !offline() && Date.now() >= retryAfter) {
          retryAfter = Date.now() + 30_000
          void get().reconnect()
        }
        if (get().onboardingPending && !offline()) {
          if (verified) void syncOnboarding()
          else if (Date.now() >= retryAfter) { retryAfter=Date.now()+30_000; void get().reconnect() }
        }
        if (get().spotQueue.some(item => !item.error) && !offline()) {
          if (verified) void syncSpots()
          else if (Date.now() >= retryAfter) {
            retryAfter = Date.now() + 30_000
            void get().reconnect()
          }
        }
        if ((get().pendingCount || (verified && get().syncStatus === 'failed')) && !get().blocked && !offline()) {
          if (verified) void sync()
          else if (Date.now() >= retryAfter) {
            retryAfter = Date.now() + 30_000
            void get().reconnect()
          }
        }
      }, 10_000)
      return () => {
        window.removeEventListener('online', onOnline)
        window.removeEventListener('offline', onOffline)
        document.removeEventListener('visibilitychange', checkRecognition)
        clearInterval(recognitionTimer)
        clearInterval(timer)
        channel?.close()
        channel = undefined
      }
    },
    loadRecognition: () => recognitionRequest('/recognition'),
    loadTrust: () => loadReviewData('/trust'),
    loadModeration: () => loadReviewData('/moderation'),
    loadDiscoveryData,
    loadDiary,
    loadDiaryPage,
    async refreshDiscoveryState() {
      const owner=get().user,version=generation
      if(owner&&verified&&!offline())await refresh(owner,version)
    },
    async mutateDiscovery(path,method,body,refreshState=false) {
      const owner=get().user,version=generation
      if(!owner || !verified || offline()) throw new Error('Connect to continue.')
      const result=await request(path,method,body,controller.signal,owner.id)
      if(version!==generation)throw new Error('The active account changed.')
      if(refreshState) await refreshAffected(path,body,result,owner,version)
      return result ?? true
    },
    async refreshSavedEntries() {
      const result = await loadDiscoveryData('/discovery/saved/ids')
      if (Array.isArray(result)) set({ savedEntryIds: result })
    },
    async toggleSavedEntry(id, enabled) {
      const version = generation
      const success = await get().reviewAction('/discovery/entries/' + id + '/saved', 'PUT', { enabled }, enabled ? 'Entry saved.' : 'Entry removed from saved places.')
      if (success && version === generation) set(state => ({ savedEntryIds: enabled ? [...new Set([...state.savedEntryIds, id])] : state.savedEntryIds.filter(item => item !== id) }))
      return success
    },
    async queueSpot(body) {
      const owner = get().user, version = generation
      if (!owner) return false
      try {
        await saveJournal(owner, current => {
          if (version !== generation) throw new Error('The account changed.')
          const queue = current.spotQueue || []
          if (queue.some(item => item.id === body.id)) return current
          return { ...current, spotQueue: [...queue, { id: body.id, body, error: '' }] }
        }, version)
        if (version !== generation) return false
        set({ notice: 'Spot saved on this device. It will publish when connected.' })
        void syncSpots(true)
        return true
      } catch (error) {
        if (version === generation) set({ notice: error.message })
        return false
      }
    },
    async retrySpot(id) {
      const owner = get().user, version = generation
      if (!owner) return
      await saveJournal(owner, current => ({ ...current, spotQueue: (current.spotQueue || []).map(item => item.id === id ? { ...item, error: '' } : item) }), version)
      if (version === generation) void syncSpots(true)
    },
    async discardSpot(id) {
      const owner = get().user, version = generation
      if (!owner || get().syncingSpotId === id) return false
      const discard = async () => {
        const journal = await readJournal(owner.id)
        if (version !== generation || !journal?.spotQueue?.some(item => item.id === id)) return false
        await saveJournal(owner, current => ({ ...current, spotQueue: (current.spotQueue || []).filter(item => item.id !== id) }), version)
        return version === generation
      }
      return navigator.locks ? navigator.locks.request('tredit-spots-' + owner.id, discard) : discard()
    },
    async reviewAction(path, method, body, message, refreshState = false) {
      const owner = get().user
      const version = generation
      if (!owner || !verified || offline()) {
        set({ notice: 'Connect to submit this request.' })
        return false
      }
      try {
        const result=await request(path, method, body, controller.signal, owner.id)
        if (version !== generation) return false
        if (refreshState) {
          try { await refreshAffected(path,body,result,owner,version) } catch {
            if (version === generation) set({ notice: 'Decision saved. Reload to update the diary view.' })
            return version === generation
          }
        }
        if (version === generation) set({ notice: message })
        return version === generation
      } catch (error) {
        if (version === generation) set({ notice: error.message })
        return false
      }
    },
    async markHelpfulRead() {
      const owner = get().user
      const version = generation
      if (!owner || offline() || !verified) return null
      // Invalidate a polling response started before the mark-read action.
      ++badgeRequest
      await request('/recognition/notifications/read', 'PUT', {}, controller.signal, owner.id)
      if (version !== generation) return null
      return recognitionRequest('/recognition')
    },
    async resolveConflict(keepLocal) {
      const owner = get().user
      const blocked = get().blocked
      const version = generation
      if (!owner || !blocked || !verified || offline()) return false
      try {
        let remote
        if(paging){
          try{remote=await request('/trips/'+blocked.tripId+'/detail','GET',undefined,controller.signal,owner.id)}
          catch(error){if(error.status!==404)throw error}
        }else{
          const {trips,viewerId}=await request('/state','GET',undefined,controller.signal,owner.id)
          if(viewerId!==owner.id)throw new Error('The active account changed. Sign in again.')
          remote=trips.find(t=>t.id===blocked.tripId&&t.createdByUserId===owner.id)
          community=trips.filter(t=>t.createdByUserId!==owner.id)
        }
        if(version!==generation)return false
        if (keepLocal && !remote) {
          set({ notice: 'The server diary no longer exists. Download your local draft before discarding it.' })
          return false
        }
        await saveJournal(owner, current => {
          if (current.blocked?.operationId !== blocked.operationId) return current
          const pending = keepLocal ? current.pending : current.pending.filter(op => op.tripId !== blocked.tripId)
          const base = current.trips.filter(trip => trip.id !== blocked.tripId)
          if (remote) base.push(remote)
          return { ...current, trips: base, pending, blocked: null }
        }, version)
        if (version !== generation) return false
        set({ syncStatus: 'pending', syncError: '' })
        void sync(true)
        return true
      } catch (error) {
        if (version === generation) set({ notice: error.message })
        return false
      }
    },
    async retryConflict() {
      const owner = get().user
      const blocked = get().blocked
      const version = generation
      if (!owner || !blocked || !verified || offline()) return
      try {
        await saveJournal(owner, current => current.blocked?.operationId === blocked.operationId
          ? { ...current, blocked: null }
          : current, version)
        if (version === generation) void sync(true)
      } catch (error) {
        if (version === generation) set({ notice: error.message })
      }
    },
    async exportDraft() {
      const owner = get().user
      if (!owner) return
      try {
        const [journal, editors] = await Promise.all([readJournal(owner.id), listEditors(owner.id)])
        if (!journal || get().user?.id !== owner.id) return
        const blob = new Blob([JSON.stringify({ owner: journal.owner, diaries: localTrips(journal), pending: journal.pending, spotQueue: journal.spotQueue || [], editors }, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'tredit-private-draft.json'
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      } catch (error) {
        if (get().user?.id === owner.id) set({ notice: error.message })
      }
    },
    change,
    startTrip: data => change('/trips', 'POST', data, 'Trip diary saved on this device.'),
    pauseRecording: (reason = 'paused') => set({ isRecording: false, trackingStatus: typeof reason === 'string' ? reason : 'paused', trackingAccuracy: null }),
    resumeRecording: () => set({ isRecording: true, trackingStatus: 'locating', trackingAccuracy: null }),
    setTrackingMode: mode => {
      if (TRACKING_MODES[mode]) set({ trackingMode: mode, trackingStatus: get().isRecording ? 'locating' : get().trackingStatus, trackingAccuracy: null })
    },
    setTrackingStatus: (trackingStatus, trackingAccuracy) => {
      const accuracy = Number.isFinite(trackingAccuracy) ? Math.round(trackingAccuracy) : null
      if (get().isRecording && (get().trackingStatus !== trackingStatus || get().trackingAccuracy !== accuracy))
        set({ trackingStatus, trackingAccuracy: accuracy })
    },
    endDay() {
      get().pauseRecording()
      return change('/trips/' + get().activeTrip.id + '/day', 'POST', { day: get().activeTrip.currentDay }, 'Your next day is open.')
    },
    undoDay() {
      const trip = get().activeTrip
      if (!trip || trip.currentDay <= 1) return Promise.resolve(false)
      get().pauseRecording()
      return change('/trips/' + trip.id + '/day/undo', 'POST', { day: trip.currentDay }, 'Previous diary day restored.')
    },
    finishTrip() {
      get().pauseRecording()
      return change('/trips/' + get().activeTrip.id + '/finish', 'POST', {}, 'Trip saved to your Ledger on this device.')
    },
    async addRoutePoint(point) {
      const trip = get().activeTrip
      const tripId = trip?.id
      if (!tripId || !get().isRecording) return
      const sample = Array.isArray(point) ? { lat: point[0], lng: point[1] } : point
      if (!await change('/trips/' + tripId + '/route', 'POST', { ...sample, day: trip.currentDay })) {
        if (get().activeTrip?.id === tripId) set({ isRecording: false, trackingStatus: 'storage-error', notice: 'Tracking paused. Check device storage and resume when ready.' })
      }
    },
    async loadRoute(tripId) {
      const owner = get().user
      const version = generation
      const trip = get().trips.find(item => item.id === tripId && item.createdByUserId === owner?.id)
      if (!trip) return { samples: [], cached: true }
      const cached = normalizeRouteSamples(trip.routeSamples, trip.route)
      // A local trip has no server route until its create operation is acknowledged.
      if (!verified || offline() || trip.revision === null) return { samples: cached, cached: true }
      try {
        let samples=[], revision, cursor=null
        if(paging){
          do {
            const page=await request('/trips/'+tripId+'/route?page=1&limit=1000'+(cursor?'&after='+encodeURIComponent(cursor):''),'GET',undefined,controller.signal,owner.id)
            if(version!==generation)return {samples:[],cached:true}
            if(revision!=null&&revision!==page.revision)throw new Error('Route changed while loading. Try again.')
            revision=page.revision
            samples.push(...page.samples)
            cursor=page.next
          }while(cursor)
        }else samples=await request('/trips/'+tripId+'/route?details=1','GET',undefined,controller.signal,owner.id)
        if (version !== generation) return { samples: [], cached: true }
        if (!Array.isArray(samples) || !samples.every(sample => validCoordinate(sample.lat, sample.lng)))
          throw new Error('Invalid route response.')
        if(paging&&get().trips.find(item=>item.id===tripId)?.revision!==revision){
          await loadDiary(tripId)
        }
        await saveJournal(owner, journal => ({
          ...journal,
          trips: journal.trips.map(item => item.id === tripId && (!paging||item.revision===revision) ? { ...item, routeSamples: samples, route: samples.map(sample => [sample.lat, sample.lng]),routeComplete:true } : item),
        }), version)
        if (version !== generation) return { samples: [], cached: true }
        const updated = get().trips.find(item => item.id === tripId)
        return { samples: normalizeRouteSamples(updated?.routeSamples, updated?.route), cached: Boolean(paging&&!updated?.routeComplete) }
      } catch {
        return { samples: cached, cached: true }
      }
    },
    addPin: pin => change('/trips/' + get().activeTrip.id + '/pins', 'POST', pin, 'Pin saved on this device.'),
    getPublishedTrips: () => get().trips.filter(t => t.visibility === 'published'),
    getPastTrips: () => get().trips.filter(t => t.status === 'archived' && t.createdByUserId === get().user?.id),
    getFutureTrips: () => get().trips.filter(t => t.status === 'draft' && t.createdByUserId === get().user?.id),
  }
})
