import { spawnSync } from 'node:child_process'
import process from 'node:process'

if(!process.env.TEST_DATABASE_URL)throw new Error('TEST_DATABASE_URL is required. Integration tests must not be skipped.')
const result=spawnSync(process.execPath,['--test','--test-concurrency=1','--test-reporter=tap'],{encoding:'utf8',env:process.env,maxBuffer:10*1024*1024})
process.stdout.write(result.stdout||'')
process.stderr.write(result.stderr||'')
if(result.error)throw result.error
if(/# SKIP\b|# skipped [1-9]\d*/i.test(result.stdout||'')){
  console.error('Required test run contained skipped tests.')
  process.exitCode=1
}else process.exitCode=result.status??1
