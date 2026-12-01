// Explicit local-only API fixture: fictional ETB in its own disposable DB.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createDisposablePgM40} from './postgres-host.mjs';
import {sha} from '../model.mjs';
const args=process.argv.slice(2);
if(!args.includes('--qa'))throw Error('Explicit --qa is required; this server never uses production accounts.');
const option=(name,fallback)=>{const index=args.indexOf(name);return index<0?fallback:args[index+1];};
const port=Number(option('--port','8771')),origin=option('--origin','http://127.0.0.1:3000');
const originUrl=new URL(origin);
if(!Number.isInteger(port)||port<1024||port>65535||!['127.0.0.1','localhost'].includes(originUrl.hostname)||originUrl.protocol!=='http:'||originUrl.origin!==origin)throw Error('QA loopback origin and unprivileged port required.');
const resumePath=option('--resume-fixture',null),resumeFixture=resumePath?JSON.parse(await readFile(resumePath,'utf8')):null;
const host=await createDisposablePgM40({origin,deterministic:false,resumeFixture});
const player=host.resumedPlayer??await host.seed({player:10000000n,house:1000000000n});
const sessionId=sha('zplay-machine-session:'+player.cookie);
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store',...headers}});
const server=createServer(async(incoming,outgoing)=>{
  try{
    const url=new URL(incoming.url,origin);
    if(url.pathname==='/__qa__/health'){
      await host.pool.query('SELECT 1');const response=json({fixture:true,fictionalETB:true,database:'disposable',gameId:'ssg72_multi_hot_40_v1'});outgoing.writeHead(response.status,Object.fromEntries(response.headers));outgoing.end(await response.text());return;
    }
    if(url.pathname==='/__qa__/ledger'){
      const response=json({fixture:true,fictionalETB:true,...await host.snapshot(player)});outgoing.writeHead(response.status,Object.fromEntries(response.headers));outgoing.end(await response.text());return;
    }
    const headers=new Headers();for(const[key,value]of Object.entries(incoming.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join('; '):value);
    // The sole account belongs to this explicitly opted-in disposable fixture.
    // An existing unrelated cookie is never interpreted as a real account.
    headers.set('cookie','sw_session='+player.cookie);
    const request=new Request(url,{method:incoming.method,headers});
    let response;
    if(url.pathname==='/api/machine-session'&&incoming.method==='GET'){
      const state=await host.binding.state(request);
      response=json({authenticated:true,currency:'ETB',balance:state.balance,sessionId,fixture:true,fictionalETB:true},200,
        {'set-cookie':'sw_session='+player.cookie+'; Path=/; HttpOnly; SameSite=Strict'});
    }else{
      let body;
      if(incoming.method==='POST'){
        if(headers.get('x-zplay-machine-session')!==sessionId)throw Object.assign(Error('MACHINE_SESSION_CHANGED'),{status:403});
        let count=0;const chunks=[];for await(const chunk of incoming){count+=chunk.length;if(count>16000)throw Object.assign(Error('BODY_TOO_LARGE'),{status:413});chunks.push(chunk);}
        try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(Error('INVALID_JSON'),{status:400});}
      }
      response=await host.binding.handle(request,{body})??json({detail:'QA_M40_ROUTE_NOT_FOUND'},404);
    }
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));outgoing.end(await response.text());
  }catch(error){const response=json({detail:error.status?error.message:'TEMPORARILY_UNAVAILABLE_RETRY_SAME_TOKEN',fixture:true},error.status??503);outgoing.writeHead(response.status,Object.fromEntries(response.headers));outgoing.end(await response.text());}
});
let stopping=false;
async function stop(){if(stopping)return;stopping=true;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await host.close();}
process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});}
catch(error){await host.close();throw error;}
process.stdout.write(JSON.stringify({event:'m40_qa_fixture_ready',url:'http://127.0.0.1:'+port,origin,fixture:true,fictionalETB:true,actualPostgres:true,productionAccounts:false,productionRandomLaw:true})+'\n');
