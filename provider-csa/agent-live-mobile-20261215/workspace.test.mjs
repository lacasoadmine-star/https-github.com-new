import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {Script} from 'node:vm'
import {randomUUID} from 'node:crypto'
import worker,{upgrade} from './worker.mjs'
import previous,{patchPublicBundle} from '../video-parity-20261214/release/worker.mjs'
import {selfDepositInput,selfDepositPurpose,SELF_DEPOSIT_ACCOUNT} from '../server/self-deposit.mjs'
import {verifyMobileMoneyReceipt} from '../server/native-mobile-money-plan.mjs'

test('wallet role guard and amount bounds in minor units',()=>{
 for(const tier of ['agent','sub_agent'])assert.throws(()=>selfDepositPurpose({role:'agent',tier}),{status:403})
 for(const tier of ['super_agent','master_agent'])assert.equal(selfDepositPurpose({role:'agent',tier}),'agent')
 assert.equal(selfDepositPurpose({role:'player'}),'player')
 for(const [purpose,min,max] of [['agent',10000,10000000],['player',100,1000000]]){
  const fields={key:randomUUID(),purpose,receipt:'Transaction ID: TEST123456'}
  for(const amount of [min,max])assert.equal(selfDepositInput({...fields,amount:String(amount)}).amount,BigInt(amount)*100n)
  for(const amount of [min-.01,max+.01])assert.throws(()=>selfDepositInput({...fields,amount:String(amount)}))
  const sms=selfDepositInput({...fields,amount:String(min)})
  const url=selfDepositInput({...fields,amount:String(min),receipt:'https://transactioninfo.ethiotelecom.et/receipt/test123456'})
  assert.equal(sms.reference,url.reference)
 }
})
test('only confirmed ETB receipts for the exact receiver and amount pass',()=>{
 const verify=diff=>verifyMobileMoneyReceipt({success:true,exists:true,data:{transaction_number:'TEST123456',bank:'telebirr',verification_method:'official',receipt:{status:'completed',transaction_date:'2026-12-10T00:00:00Z',currency:'ETB',amount:'100',receiver_account:SELF_DEPOSIT_ACCOUNT,...diff}}},
 {reference:'TEST123456',amount:10000n,receiver:SELF_DEPOSIT_ACCOUNT,notBefore:'2026-12-01'},x=>BigInt(x)*100n,()=>Date.parse('2026-12-11'))
 assert.equal(verify({}).ok,true)
 for(const diff of [{amount:'101'},{currency:'USD'},{status:'pending'},{receiver_account:'INVALID'}])assert.equal(verify(diff).ok,false)
})
test('unrelated requests and older sources fall through to the existing release',async()=>{
 assert.equal(upgrade('other version'),'other version')
 const req=new Request('https://agentsystem.superwinn.net/not-an-agent-asset')
 assert.equal((await worker.fetch(req,{})).status,(await previous.fetch(req,{})).status)
})
test('check assembled workspace, existing owner tree, fallback and asset headers',{skip:!process.env.AGENT_BUNDLE},async()=>{
 const raw=readFileSync(process.env.AGENT_BUNDLE,'utf8')
 const old=patchPublicBundle(raw),next=upgrade(old)
 new Script(next)
 assert.ok(next.includes("props.user?.role==='agent'?SWLiveAWApp:AWApp"))
 assert.ok(next.includes(old.slice(old.indexOf('function AWApp('),old.indexOf('/* agent-account-actions-20261215 */'))))
 assert.equal(upgrade(next),next)
 const env={AGENT_ORIGIN:{fetch:async()=>new Response(raw)}}
 for(const method of ['GET','HEAD']){
  const res=await worker.fetch(new Request('https://agentsystem.superwinn.net/assets/agent-reference-v2134.js',{method}),env)
  assert.ok(res.headers.has('x-sw-workspace'))
  assert.equal(await res.text(),method==='GET'?next:'')
 }
 const drift=raw.replace('function AWAccounts(','function OtherAccounts(')
 const fallback=await worker.fetch(new Request('https://agent.superwinn.net/assets/agent-reference-v2134.js'),{AGENT_ORIGIN:{fetch:async()=>new Response(drift)}})
 assert.equal(await fallback.text(),patchPublicBundle(drift))
})
import {SWOperationsRead} from './client.mjs'
test('retry only a transient read error, never a payment or a permission denial',async()=>{
 let attempts=0
 const read=async path=>{attempts++;if(attempts===1)throw Object.assign(Error(),{status:500});return path}
 assert.equal(await SWOperationsRead('operations',read),'operations')
 assert.equal(attempts,2)
 await assert.rejects(SWOperationsRead('transfer',read))
 assert.equal(attempts,2)
 await assert.rejects(SWOperationsRead('agent-payment-history',async()=>{attempts++;throw Object.assign(Error(),{status:403})}))
 assert.equal(attempts,3)
})

import {SWCentralFigures,SWFinanceFields,SWCommissionRows} from './client.mjs'
const owner={id:'O',role:'owner'},day='2026-12-15'
const row={role:'agent',id:'A',balance_minor:'12000',credit_outstanding_minor:'900',credit_capacity_minor:'6000',commission_pending_minor:'20',commission_paid_minor:'10000',commission_period_minor:'10'}
const page={actor:owner,owner:true,currency:'ETB',moneyUnit:'MINOR',accounts:[row],next:null}
test('own agent only, debt is negative and a paid commission is not counted twice',()=>{
 assert.deepEqual(SWFinanceFields(row),[['Balance',12000n],['Credit',-900n],['Credit Line',6000n]])
 const daily=[{agent_id:'A',earned_minor:'500'},{agent_id:'B',earned_minor:'400'}]
 assert.deepEqual(SWCommissionRows({daily},row).map(r=>r.earned_minor),['500'])
 assert.deepEqual(SWCommissionRows({daily},owner),[])
})
test('owner totals include all agents once, exclude other roles and only read the requested date',async()=>{
 const paths=[]
 const result=await SWCentralFigures(owner,day,async path=>{
  paths.push(path)
  return paths.length===1?{...page,accounts:Array.from({length:100},(_,i)=>({...row,id:'a'+i})),next:'100'}:
   {...page,accounts:[row,...['player','owner','cashier'].map(role=>({...row,role}))]}
 })
 assert.deepEqual(paths,['0','100'].map(n=>'management-finance?from='+day+'&to='+day+'&after='+n))
 assert.equal(result.balance_minor,1212000n)
 assert.equal(result.commission_period_minor,1010n)
 assert.equal(result.commission_paid_minor,1010000n)
 assert.equal(result.commission_pending_minor,2020n)
 assert.equal(SWFinanceFields(result)[1][1],-90900n)
})
test('never show a partial total, stale identity or unreadable amount',async()=>{
 let calls=0
 await assert.rejects(SWCentralFigures(row,day,()=>calls++))
 assert.equal(calls,0)
 for(const diff of [{actor:{...owner,id:'X'}},{owner:false},{accounts:[row,row]},{next:'0'},{currency:'USD'},{accounts:[{...row,balance_minor:'1.5'}]}]){
  await assert.rejects(SWCentralFigures(owner,day,async()=>({...page,...diff})))
 }
 assert.equal(await SWCentralFigures(owner,day,async()=>page,()=>false),null)
})
test('agent payment menu has no commission or credit mutation path',{skip:!process.env.AGENT_BUNDLE},()=>{
 const code=upgrade(patchPublicBundle(readFileSync(process.env.AGENT_BUNDLE,'utf8')))
 const start=code.indexOf('function SWOwnerPaymentView(')
 assert.ok(start>0)
 const locked=code.slice(start,code.indexOf('\n}',start))
 assert.ok(locked.includes("disabled:true,className:'teal'"))
 assert.doesNotMatch(locked,/\bie\(|onSubmit|onTransfer|fetch\(/)
 for(const name of ['By Cash','Cashless','PaymentSource *','From Balance','From Credit','Transfer'])assert.ok(locked.includes(name))
 assert.ok(code.includes("['pay-commission','give-credit'].includes(sheet.kind)&&AWEl(SWOwnerPaymentView"))
})
