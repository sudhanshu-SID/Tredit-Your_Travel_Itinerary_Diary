import { useState } from 'react'
import { useNavigate,useParams,Link } from 'react-router-dom'
import { useStore } from '../store/useStore'

export default function ShareLinkPage(){
  const {token}=useParams()
  const navigate=useNavigate()
  const {accountVerified,mutateDiscovery}=useStore()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function open(){
    setBusy(true);setError('')
    try{
      const result=await mutateDiscovery('/share-links/redeem','POST',{token},true)
      navigate('/trip/'+result.id,{replace:true})
    }catch(error){setError(error.message)}finally{setBusy(false)}
  }
  return <main className="page-shell space-y-4"><h1>Open shared diary</h1><p className="text-sm text-on-surface-variant">This private link is addressed to a specific traveller and expires after seven days.</p>{error&&<p role="alert">{error}</p>}<button className="action bg-primary text-white" disabled={!accountVerified||!navigator.onLine||busy} onClick={open}>{busy?'Opening...':'Open diary'}</button><Link className="block text-sm text-primary underline" to="/explore">Return to Explore</Link></main>
}
