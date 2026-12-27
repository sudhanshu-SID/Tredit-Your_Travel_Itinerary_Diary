import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { updateJournal,readJournal,writeEditor,readEditor,rememberAccount,rememberedAccount,eraseLocalAccount } from '../src/store/offlineStorage.js'

test('account cleanup erases only the requested account and its unfinished drafts',async t=>{
  const values=new Map()
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)}
  t.after(()=>{delete globalThis.localStorage})
  const owner={id:'delete-owner',name:'Owner'},other={id:'delete-other',name:'Other'}
  await updateJournal(owner,current=>({...current,spotQueue:[{id:'queued'}]}))
  await updateJournal(other,current=>({...current,spotQueue:[{id:'other-queued'}]}))
  await writeEditor(owner.id,'community-spot',{title:'Private draft'})
  await writeEditor(other.id,'community-spot',{title:'Other draft'})
  rememberAccount(owner.id)
  await eraseLocalAccount(owner.id)
  assert.equal(await readJournal(owner.id),undefined)
  assert.equal(await readEditor(owner.id,'community-spot'),undefined)
  assert.equal(rememberedAccount(),null)
  assert.equal((await readJournal(other.id)).spotQueue.length,1)
  assert.equal((await readEditor(other.id,'community-spot')).title,'Other draft')
})
