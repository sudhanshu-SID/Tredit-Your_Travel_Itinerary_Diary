import photos from './destinationPhotos.json' with { type: 'json' }

export function cataloguePhoto({name,image}) {
  const key=name.toLowerCase()
  return Object.hasOwn(photos,key) ? photos[key] : image
}

const names = Object.keys(photos).sort((a,b)=>b.length-a.length)
export function destinationPhoto(destination='') {
  const place=(destination || '').toLowerCase().trim()
  if (Object.hasOwn(photos,place)) return photos[place]
  const words=' '+place.replace(/[^a-z0-9]+/g,' ')+' '
  const name=names.find(key=>words.includes(' '+key+' '))
  return name ? photos[name] : undefined
}
