import { NextRequest } from 'next/server'
import { expect,it } from 'vitest'
import { proxy } from '@/proxy'
it('rejects rebinding and cross-origin writes, including to internal routes',()=>{
  const submit=(host:string,origin:string,path='/api/local/session')=>proxy(new NextRequest('http://127.0.0.1:3000'+path,{method:'POST',headers:{host,origin}})).status
  expect(submit('127.0.0.1:3000','http://127.0.0.1:3000')).toBe(200)
  expect(submit('attacker.invalid','http://127.0.0.1:3000')).toBe(403)
  expect(submit('127.0.0.1:3000','https://attacker.invalid','/api/internal/sync')).toBe(403)
})
