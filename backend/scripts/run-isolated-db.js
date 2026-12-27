import pg from 'pg'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const password=(await readFile(new URL('../.local/admin-password',import.meta.url),'utf8')).trim()
const admin=new pg.Client({host:'127.0.0.1',port:55439,user:'postgres',password,database:'postgres'})
await admin.connect()
const database='tredit_test_'+randomUUID().replaceAll('-','')
await admin.query('CREATE DATABASE '+database)
try{
  const url='postgresql://postgres:'+encodeURIComponent(password)+'@127.0.0.1:55439/'+database
  const browser=process.argv.includes('--browser')
  const cwd=fileURLToPath(new URL(browser?'../../frontend/':'../',import.meta.url))
  const args=browser?['node_modules/@playwright/test/cli.js','test','--config=playwright.integration.config.js','--workers=1']:['scripts/run-required-tests.js']
  const result=spawnSync(process.execPath,args,{cwd,stdio:'inherit',env:{...process.env,TEST_DATABASE_URL:url}})
  process.exitCode=result.status??1
}finally{
  await admin.query('DROP DATABASE '+database)
  await admin.end()
}
