import { useDiaryPage } from '../../utils/useDiaryPage'
import TripCard from './TripCard'

export function DiaryPageControls({page}) {
  if(!page.online)return null
  return <div className="space-y-2">
    {page.loading&&<p role="status">Loading diaries...</p>}
    {page.error&&<p role="alert">{page.error}</p>}
    <div className="flex gap-2">{page.offset>0&&<button className="action" onClick={page.previous}>Previous page</button>}{page.more&&<button className="action" onClick={page.next}>Next page</button>}</div>
  </div>
}

export function DiaryResults({trips,page,empty='No diaries found.'}) {
  const rows=page.online?page.trips:trips
  return <>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{rows.map(trip=><TripCard key={trip.id} trip={trip}/>)}</div>
    {!rows.length&&!page.loading&&!page.error&&<p className="text-sm text-on-surface-variant">{empty}</p>}
    <DiaryPageControls page={page}/>
  </>
}

export default function DiaryCollection({filters,trips,empty}) {
  const page=useDiaryPage(filters)
  return <DiaryResults trips={trips} page={page} empty={empty}/>
}
