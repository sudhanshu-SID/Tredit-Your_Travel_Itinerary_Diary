import { useEffect, useState } from 'react'
import { useStore } from '../../store/useStore'

export function useReviewData(load) {
  const { accountVerified, syncStatus } = useStore()
  const online = accountVerified && syncStatus !== 'offline' && navigator.onLine
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const result = online ? load() : Promise.resolve(null)
    result.then(value => {
      if (active) { setData(value); setError(''); setBusy(false) }
    }).catch(error => {
      if (active) { setData(null); setError(error.message); setBusy(false) }
    })
    return () => { active = false }
  }, [load, online])

  async function refresh() {
    setBusy(true)
    setError('')
    try {
      setData(await load())
    } catch (error) {
      setData(null)
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  return { data: online ? data : null, online, busy, error, refresh }
}
