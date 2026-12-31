import { expect, it, vi } from 'vitest'
import getTransactions from '@/lib/transactions/transactions'
const read = vi.hoisted(()=>vi.fn())
vi.mock('server-only',()=>({}))
vi.mock('@/lib/server/session',()=>({verifiedUser:async()=>({id:'alice'})}))
vi.mock('@/lib/server/database',()=>({database:()=>read}))
it('opens cached history for the verified owner without syncing or exposing credentials',async()=>{
  read.mockResolvedValue([{token:'private',transactions:{},history_ready:false}])
  expect(await getTransactions()).toEqual({ready:false,updated:null,transactions:[]})
  expect(read).toHaveBeenCalledWith(expect.any(Array),'alice')
})
