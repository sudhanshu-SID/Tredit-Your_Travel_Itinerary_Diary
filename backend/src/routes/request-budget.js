export function budget(windows, limit, keyFor=req=>req.userId) {
  return (req, res, next) => {
    const now = Date.now()
    // Bounded, process-local burst protection. Durable creation limits also apply in PostgreSQL.
    if (windows.size >= 5000) for (const [key, window] of windows) if (window.until <= now) windows.delete(key)
    const key=keyFor(req)
    const previous = windows.get(key)
    const current = previous?.until > now ? previous : { count: 0, until: now + 60_000 }
    if (current.count >= limit || (!previous && windows.size >= 5000)) {
      res.set('Retry-After', String(Math.max(1,Math.ceil((current.until-now)/1000))))
      return res.status(429).json({ error: 'Requests are temporarily limited. Try again in a minute.' })
    }
    current.count++
    windows.set(key, current)
    next()
  }
}

