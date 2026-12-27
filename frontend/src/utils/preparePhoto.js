function readDataUrl(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(new Error('Could not read the photo.'))
    reader.readAsDataURL(blob)
  })
}

// Keep small originals; downsize large captures before they reach IndexedDB or the API.
export async function preparePhoto(file) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5_000_000)
    throw new Error('Choose a JPEG, PNG or WebP under 5 MB.')
  if(file.size<=500_000||typeof createImageBitmap!=='function')return readDataUrl(file)
  let bitmap
  try{
    bitmap=await createImageBitmap(file)
    if(bitmap.width*bitmap.height>50_000_000)throw new Error('Choose a smaller image.')
    const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(bitmap.width*scale))
    canvas.height=Math.max(1,Math.round(bitmap.height*scale))
    const context=canvas.getContext('2d')
    if(!context)return readDataUrl(file)
    context.drawImage(bitmap,0,0,canvas.width,canvas.height)
    const compressed=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.82))
    return readDataUrl(compressed&&compressed.size<file.size?compressed:file)
  }finally{bitmap?.close()}
}
