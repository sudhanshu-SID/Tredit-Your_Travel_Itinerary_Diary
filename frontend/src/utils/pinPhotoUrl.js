export function pinPhotoUrl(pin, thumbnail=false) {
  if (pin.localPhoto) return pin.localPhoto
  const path = '/api/pins/' + pin.id + '/photo'
  const query = new URLSearchParams()
  if(pin.photoVersion)query.set('v',pin.photoVersion)
  if(thumbnail)query.set('size','thumb')
  return query.size ? path+'?'+query : path
}

export function stopPhotoUrl(stop, thumbnail=false) {
  if (stop.localPhoto) return stop.localPhoto
  const path = '/api/planned-stops/' + stop.id + '/photo'
  const query = new URLSearchParams()
  if(stop.photoVersion)query.set('v',stop.photoVersion)
  if(thumbnail)query.set('size','thumb')
  return query.size ? path+'?'+query : path
}
