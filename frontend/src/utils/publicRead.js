export async function publicRead(path,signal){
  const response=await fetch('/api'+path,{credentials:'omit',cache:'no-store',signal})
  if(!response.ok)throw new Error(response.status===404?'This page is not public.':'Unable to load this page. Try again shortly.')
  return response.json()
}
