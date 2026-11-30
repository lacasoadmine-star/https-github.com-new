async ({page,context})=>{
 const data=__FIXTURE_DATA__;
 const failures=[],errors=[],requests=[],blocked=[],mediaCache=new Map(),tokens=new Map(),rounds=[];
 let balance=100000n,sequence=0,rejectNext=false,delayNext=0,authenticated=true,mediaBytes=0;
 const cents=value=>BigInt(String(value).split('.')[0])*100n+BigInt((String(value).split('.')[1]||'').padEnd(2,'0'));
 const money=value=>{const sign=value<0n?'-':'';if(value<0n)value=-value;return sign+String(value/100n)+'.'+String(value%100n).padStart(2,'0');};
 const snapshot=()=>({...data.session,authenticated,balance:money(balance)});
 const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');
 const assert=(condition,message)=>{if(!condition)throw Error(message);};
 page.on('pageerror',error=>errors.push(String(error.message||error)));
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),method=request.method(),pathname=url.pathname;
  const json=(value,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'cache-control':'no-store','x-local-qa':'simulated-only'},body:JSON.stringify(value)});
  try{
   if(url.origin!==data.origin){blocked.push({url:url.href,method});return route.abort();}
   if(pathname.startsWith('/api/')){
    requests.push({path:pathname,method});
    if(pathname==='/api/machine-session'||pathname==='/api/slots/session')return json(snapshot());
    if(!authenticated)return json({detail:'PLAYER_SESSION_EXPIRED'},401);
    if(method==='GET'){
     if(pathname==='/api/slots/games/'+data.gameId)return json(data.model);
     if(pathname==='/api/slots/state/'+data.gameId)return json(data.state);
     if(pathname==='/api/slots/balance')return json({currency:'ETB',balance:money(balance)});
     if(pathname==='/api/slots/rounds')return json({items:rounds.map(result=>({id:result.roundId,created_at:result.createdAt,result_json:result}))});
     if(pathname.startsWith('/api/slots/rounds/')){const result=rounds.find(item=>item.roundId===pathname.split('/').at(-1));return result?json(result):json({detail:'ROUND_NOT_FOUND'},404);}
    }
    if(method==='POST'&&pathname==='/api/slots/spin'){
     const body=request.postDataJSON();
     if(request.headers()['x-zplay-machine-session']!==data.session.sessionId)return json({detail:'MACHINE_SESSION_CHANGED'},403);
     if(body.gameId!==data.gameId||!data.rounds[body.bet]||body.mathVersion!==data.model.mathVersion)return json({detail:'GAME_BET_OR_TOKEN_INVALID'},400);
     if(tokens.has(body.roundToken))return json(tokens.get(body.roundToken));
     if(rejectNext){rejectNext=false;return json({detail:'HOUSE_RESERVE_INSUFFICIENT'},503);}
     const delay=delayNext;delayNext=0;if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
     const result=structuredClone(data.rounds[body.bet][sequence++%2?'loss':'win']),before=balance,win=cents(result.finalWin),stake=cents(body.bet);
     if(stake>balance)return json({detail:'INSUFFICIENT_FUNDS'},402);
     balance=before-stake+win;
     const receipt={currency:'ETB',balanceBefore:money(before),chargedStake:body.bet,finalWin:money(win),balanceAfter:money(balance),netChange:money(win-stake)};
     Object.assign(result,receipt,{walletReceipt:receipt,roundId:crypto.randomUUID(),createdAt:new Date().toISOString(),qaSimulated:true});
     tokens.set(body.roundToken,result);rounds.unshift(result);return json(result);
    }
    return json({detail:'ISOLATED_QA_ENDPOINT_NOT_ENABLED'},404);
   }
   if(method!=='GET'){blocked.push({url:url.href,method});return route.abort();}
   if(pathname==='/games/'+data.gameId)return route.fulfill({status:200,contentType:'text/html',headers:{'cache-control':'no-store','content-security-policy':"default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';img-src 'self' data: blob:;font-src 'self' data: blob:;media-src 'self' data: blob:;connect-src 'self';object-src 'none';frame-src 'none'"},body:data.html});
   if(pathname==='/favicon.ico')return route.fulfill({status:204,body:''});
   const asset=data.resources[pathname];if(!asset){failures.push({path:pathname,error:'ASSET_NOT_IN_CLOSURE'});return route.fulfill({status:404,body:'Missing QA asset'});}
   if(asset.body!==undefined)return route.fulfill({status:200,contentType:asset.type,body:asset.body});
   if(!mediaCache.has(asset.url))mediaCache.set(asset.url,(async()=>{
    const source=new URL(asset.url);assert(source.origin==='https://superwin-player.apdiy61.workers.dev','MEDIA_ORIGIN');
    const response=await context.request.get(asset.url,{timeout:20000});assert(response.status()===200,'MEDIA_STATUS_'+response.status()+':'+pathname);
    const bytes=await response.body();assert(bytes.length===asset.size,'MEDIA_SIZE:'+pathname);assert(await hash(bytes)===asset.sha256,'MEDIA_HASH:'+pathname);mediaBytes+=bytes.length;return bytes;
   })());
   return route.fulfill({status:200,contentType:asset.type,body:await mediaCache.get(asset.url)});
  }catch(error){failures.push({path:pathname,error:String(error.message||error)});try{return await route.fulfill({status:500,body:'QA resource failure'});}catch{}}
 });
 const reports=[],screenshots=[];
 const diagnostic=()=>page.evaluate(async release=>(await import('/'+release+'/controller.mjs')).diagnostics(),data.release);
 try{
  await page.setViewportSize({width:390,height:844});
  await page.goto(data.origin+'/games/'+data.gameId,{waitUntil:'domcontentloaded',timeout:30000});
  await page.waitForFunction(()=>document.body.dataset.state==='ready',null,{timeout:30000});
  await page.locator('#official-startup').waitFor({state:'hidden',timeout:15000});
  await page.locator('#sound-yes').click({timeout:5000});
  await page.locator('#sound-consent').waitFor({state:'hidden',timeout:5000});
  for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
   await page.setViewportSize(viewport);await page.waitForTimeout(160);
   const before=await diagnostic();assert(before.nativeArtworkLoaded,'ARTWORK_NOT_READY');
   const acceptedBefore=rounds.length;
   await page.locator('#auto').click();
   const choice=page.locator('#auto-dialog [data-auto-count="25"]');if(await choice.count())await choice.click();
   await page.waitForTimeout(100);assert(rounds.length===acceptedBefore,'AUTO_STARTED_BEFORE_START_PLAY');
   await page.locator('#auto-dialog button[aria-label*="Close"]').first().click();
   const bankBefore=money(balance);rejectNext=true;await page.locator('#spin').click();
   await page.waitForFunction(()=>document.body.dataset.state==='ready'&&document.getElementById('notice-text').textContent.includes('No stake was charged'),null,{timeout:6000});
   assert(rounds.length===acceptedBefore&&money(balance)===bankBefore,'REJECTION_CHANGED_BALANCE');
   const rejected=await diagnostic();assert(rejected.state==='ready','REJECTION_DID_NOT_RESET');
   delayNext=300;await page.locator('#spin').click();
   await page.waitForFunction(()=>document.body.dataset.state==='animating',null,{timeout:6000});
   await page.locator('#spin').click();
   await page.waitForFunction(()=>document.body.dataset.state==='ready',null,{timeout:6000});
   assert(rounds.length===acceptedBefore+1,'SPIN_OR_STOP_DUPLICATED_REQUEST');
   const settled=await diagnostic();assert(settled.authoritativeBalance===money(balance),'DISPLAY_BALANCE_MISMATCH');
   await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
   const blurred=await diagnostic();assert(blurred.audioNodes===0&&blurred.audioSuspended,'BLUR_DID_NOT_STOP_AUDIO');
   await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await page.waitForTimeout(100);
   const controls=await page.evaluate(()=>Object.fromEntries(['machine-canvas','spin','auto','stake-open'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return[id,{x:r.x,y:r.y,width:r.width,height:r.height}];})));
   reports.push({viewport,autoWaitedForStart:true,rejectedRoundReset:true,rejectedWalletUnchanged:true,delayedSpinAndStopAcceptedOnce:true,blurStoppedAudio:true,state:settled.state,balance:settled.authoritativeBalance,controls});
   screenshots.push({width:viewport.width,height:viewport.height,base64:(await page.screenshot({type:'png'})).toString('base64')});
  }
 }catch(error){reports.push({failure:String(error.message||error),bodyState:await page.evaluate(()=>document.body?.dataset.state).catch(()=>null)});screenshots.push({width:390,height:844,failure:true,base64:(await page.screenshot({type:'png'})).toString('base64')});}
 return {game:data.name,release:data.release,reports,screenshots,errors,assetFailures:failures,requests,blocked,acceptedFixtureRounds:rounds.length,mediaFiles:mediaCache.size,mediaBytes,productionTransactions:0};
}
