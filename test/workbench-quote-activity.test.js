import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {expect,it} from 'vitest'
import {prepareRequest} from '../skills/ework-free-data-sources/scripts/query.mjs'

const dir=process.env.EWORK_VERIFY_TAPE
const read=file=>JSON.parse(readFileSync(join(dir,file),'utf8'))
const raw=file=>new TextDecoder('gb18030').decode(readFileSync(join(dir,file)))
const source=name=>{
 const {url}=read(name+'/qt.json')
 const symbols=new URL(url).searchParams.get('q').split(',')
 const request=prepareRequest('tencent-quotes',{symbols})
 expect(String(request.endpoint)).toBe(url)
 const body=raw(name+'/qt.raw')
 return {body,...request.normalize(body)}
}

// Simultaneous public receipts at the mid-day recess. Compare the gross
// amount and session day before using the independent share counts.
it.runIf(dir)('checks whole-lot volume against two published feeds without applying that scale to another market',()=>{
 const {body,records,units}=source('source-a')
 const shares=new Map([...raw('source-a/sina.raw').matchAll(/hq_str_(\w+)="([^"]*)"/gu)].map(m=>[m[1],m[2].split(',')]))
 const quotes=new Map([...body.matchAll(/v_(\w+)="([^"]*)"/gu)].map(m=>[m[1],m[2].split('~')]))
 expect(records).toHaveLength(6)
 expect(units.volumeLots).toContain('手')
 for(const row of records){
  const other=shares.get(row.symbol),quote=quotes.get(row.symbol)
  expect(row.time.slice(0,10)).toBe(other[30])
  expect(Math.abs(Number(quote[35].split('/')[2])-Number(other[9]))).toBeLessThan(1)
  expect(row.volumeLots).toBe(Math.round(Number(other[8])/100))
  expect(row.volumeUnit).toBe('手')
  expect(row.change).toBe(Number(quote[31]))
  expect(row.changePercent).toBe(Number(quote[32]))
 }
 const different=source('source-other')
 expect(different.records).toHaveLength(5)
 expect(different.units.volumeLots).toBeUndefined()
 expect(different.records.every(r=>!Object.hasOwn(r,'volumeLots')&&!Object.hasOwn(r,'volumeUnit'))).toBe(true)
})
