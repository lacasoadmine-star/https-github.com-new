async ({page,context})=>{
 const data=__FIXTURE_DATA__;
 const viewport=data.qaViewport||{width:390,height:844};
 const browser=context.browser();
 context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:viewport.width<600,hasTouch:viewport.width<600,...(viewport.width<600?{userAgent:"Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"}:{})});
 page=await context.newPage();
 page.setDefaultTimeout(6000);
 const failures=[],errors=[],requests=[],blocked=[],mediaCache=new Map(),tokens=new Map(),rounds=[],submittedTokens=[];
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
     const body=request.postDataJSON();submittedTokens.push(body.roundToken);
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
 const capture=async name=>screenshots.push({name,width:viewport.width,height:viewport.height,mimeType:'image/jpeg',base64:(await page.screenshot({type:'jpeg',quality:86})).toString('base64')});
 const clicks=()=>requests.filter(r=>r.path==='/api/slots/spin'&&r.method==='POST').length;
 const clickVisible=async selectors=>{for(const selector of selectors){const locator=page.locator(selector).first();if(await locator.isVisible()){await locator.click();return selector;}}throw Error('NO_VISIBLE_CONTROL:'+selectors.join(','));};
 const controls=()=>page.evaluate(()=>Object.fromEntries(['machine','machine-canvas','spin','auto','stake-open','bet-quick','menu','sound'].map(id=>{const n=document.getElementById(id),r=n.getBoundingClientRect(),css=getComputedStyle(n);return[id,{x:r.x,y:r.y,width:r.width,height:r.height,display:css.display,visibility:css.visibility,disabled:n.disabled,hit:r.width&&r.height?document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')?.id:null}];})));
 let phase='load';
 try{
  await page.goto(data.origin+'/games/'+data.gameId,{waitUntil:'domcontentloaded',timeout:30000});
  await page.waitForFunction(()=>document.body.dataset.state==='ready',null,{timeout:35000});
  await page.locator('#official-startup').waitFor({state:'hidden',timeout:12000});
  if(await page.locator('#sound-consent').isVisible()){
   await capture('sound-prompt');await page.locator('#sound-yes').click();await page.locator('#sound-consent').waitFor({state:'hidden'});
  }
  await page.waitForTimeout(250);
  const initial=await diagnostic();assert(initial.nativeArtworkLoaded,'ARTWORK_NOT_READY');assert(initial.nativeControlsReady,'NATIVE_CONTROLS_NOT_READY');
  await capture('ready');
  const geometry=await controls();
  for(const id of ['spin','auto']){const r=geometry[id];assert(r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.x+r.width<=viewport.width+1&&r.y+r.height<=viewport.height+1,'CONTROL_OUT_OF_BOUNDS:'+id);assert(r.hit===id,'CONTROL_HIT_TARGET:'+id);}
  reports.push({phase:'load',status:'PASS',diagnostics:initial,geometry,viewport,userAgent:await page.evaluate(()=>navigator.userAgent)});
  phase='auto';
  const initialBalance=money(balance),initialRounds=rounds.length;
  await page.locator('#auto').click();
  const counts=await page.locator('#auto-dialog [data-auto-count]').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.autoCount)));
  assert(JSON.stringify(counts)===JSON.stringify([25,50,100,500,1000]),'AUTO_COUNTS');
  assert(await page.locator('#auto-dialog [data-auto-count="100"]').getAttribute('aria-pressed')==='true','AUTO_DEFAULT');
  assert(await page.locator('#official-auto-start').isVisible(),'AUTO_START_MISSING');
  await capture('auto');
  await page.locator('#auto-dialog [data-auto-count="50"]').click();
  await page.waitForTimeout(250);
  assert(rounds.length===initialRounds&&clicks()===0&&money(balance)===initialBalance,'AUTO_STARTED_BEFORE_START_PLAY');
  assert(await page.locator('#auto-dialog').isVisible(),'AUTO_COUNT_CLOSED_DIALOG');
  const autoBounds=await page.locator('#auto-dialog').boundingBox();
  await page.locator('#auto-dialog button[aria-label*="Close"]').click();
  reports.push({phase,status:'PASS',counts,defaultCount:100,selectedCount:50,startPlayWasNotPressed:true,inertSelection:true,modalBounds:autoBounds});
  phase='bet';
  const betOpener=await clickVisible(['#bet-quick','#stake-open','#bet-open']);
  for(let n=0;n<60&&await page.locator('.official-bet-up').isEnabled();n++)await page.locator('.official-bet-up').click();
  assert(await page.locator('.official-bet-up').isDisabled(),'BET_MIN_PAGE');
  const betValues=await page.locator('#bet-options button:not([hidden])').evaluateAll(nodes=>nodes.map(n=>n.dataset.bet));
  assert(betValues.length===Math.min(5,data.model.betLevels.length),'BET_VISIBLE_ROWS');
  await capture('bet');
  await page.locator('#bet-options button:not([hidden])').first().click();
  await page.locator('#settings').waitFor({state:'hidden'});
  const selectedBet=await page.locator('#bet-value').textContent();
  assert(selectedBet===data.model.betLevels[0],'BET_MIN_SELECTION');
  assert(await page.locator('#bet-less').isDisabled(),'BET_MIN_BOUND');
  assert(clicks()===0&&rounds.length===initialRounds,'BET_SELECTION_SPUN');
  reports.push({phase,status:'PASS',opener:betOpener,visibleLevels:betValues,selectedBet,minBoundEnforced:true,selectionDidNotSpin:true});
  phase='paytable';
  await clickVisible(['#menu','#menu-top']);
  await page.locator('#rules').waitFor({state:'visible'});
  await capture('paytable');
  const previewBefore=await page.locator('.native-help-selected').textContent();
  await page.locator('.native-help-more').click();
  const previewAfter=await page.locator('.native-help-selected').textContent();
  assert(previewAfter!==previewBefore,'PAYTABLE_PREVIEW_DID_NOT_CHANGE');
  assert(await page.locator('#bet-value').textContent()===selectedBet,'PAYTABLE_PREVIEW_CHANGED_STAKE');
  reports.push({phase,status:'PASS',previewBefore,previewAfter,actualBet:selectedBet,previewDidNotChangeStake:true});
  phase='settings';
  await page.locator('#settings [data-panel="audio"]').click();
  await page.locator('.native-help-sound-toggle').click();
  await page.waitForTimeout(150);
  const soundOff=await diagnostic();
  assert(!soundOff.officialAudioSettings.effectsEnabled&&!soundOff.officialAudioSettings.musicEnabled,'SETTINGS_SOUND_OFF');
  assert(soundOff.audioNodes===0,'MUTE_LEFT_AUDIO_NODES');
  await capture('settings-muted');
  await page.locator('.native-help-sound-toggle').click();
  await page.waitForTimeout(150);
  const soundOn=await diagnostic();
  assert(soundOn.officialAudioSettings.effectsEnabled&&soundOn.officialAudioSettings.musicEnabled,'SETTINGS_SOUND_ON');
  await capture('settings');
  await page.locator('[data-close="settings"]').click();
  reports.push({phase,status:'PASS',soundOff:{settings:soundOff.officialAudioSettings,audioNodes:soundOff.audioNodes},soundOn:{settings:soundOn.officialAudioSettings,audioNodes:soundOn.audioNodes},audibilityMeasured:false});
  phase='rejected-round';
  const acceptedBefore=rounds.length,bankBefore=money(balance);
  rejectNext=true;await page.locator('#spin').click();
  await page.waitForFunction(()=>document.body.dataset.state==='ready'&&document.getElementById('notice-text').textContent.includes('No stake was charged'),null,{timeout:7000});
  const rejected=await diagnostic();
  assert(rounds.length===acceptedBefore&&money(balance)===bankBefore,'REJECTION_CHANGED_BALANCE');
  assert(rejected.state==='ready'&&!rejected.nativePresentationState.pending,'REJECTION_DID_NOT_RESET');
  assert(await page.locator('#spin-label').textContent()==='SPIN','REJECTION_LEFT_WAIT');
  assert(await page.locator('#spin').isEnabled(),'REJECTION_LEFT_SPIN_DISABLED');
  await capture('rejected');
  reports.push({phase,status:'PASS',walletUnchanged:true,balance:bankBefore,acceptedRounds:rounds.length,spinLabel:await page.locator('#spin-label').textContent(),diagnostics:rejected});
  phase='delayed-round';
  const requestBefore=clicks();delayNext=1500;await page.locator('#spin').click();
  await page.waitForFunction(()=>document.body.dataset.state==='requesting',null,{timeout:3000});
  await page.waitForTimeout(200);
  const pending=await diagnostic();
  assert(await page.locator('#spin').isDisabled(),'DELAY_SPIN_NOT_DISABLED');
  assert(rounds.length===acceptedBefore&&money(balance)===bankBefore,'DELAY_CREDITED_EARLY');
  const spinRect=await page.locator('#spin').boundingBox();
  await page.mouse.click(spinRect.x+spinRect.width/2,spinRect.y+spinRect.height/2);
  await page.mouse.click(spinRect.x+spinRect.width/2,spinRect.y+spinRect.height/2);
  assert(clicks()===requestBefore+1,'DELAY_DUPLICATED_POST');
  await capture('delayed');
  await page.waitForFunction(()=>document.body.dataset.state==='animating',null,{timeout:6000});
  assert(await page.locator('#spin-label').textContent()==='STOP','ANIMATION_STOP_MISSING');
  await page.locator('#spin').click();
  await page.waitForFunction(()=>document.body.dataset.state==='ready',null,{timeout:12000});
  const settled=await diagnostic();
  assert(rounds.length===acceptedBefore+1,'SPIN_OR_STOP_DUPLICATED_ROUND');
  assert(clicks()===requestBefore+1,'STOP_SENT_ANOTHER_POST');
  assert(settled.authoritativeBalance===money(balance),'DISPLAY_BALANCE_MISMATCH');
  assert(!settled.nativePresentationState.pending,'SETTLEMENT_LEFT_PENDING_VISUAL');
  await capture('settled');
  reports.push({phase,status:'PASS',delayMs:1500,pendingState:pending.state,pendingVisual:pending.nativePresentationState,earlyDebitOrCredit:false,rapidTapsIgnored:true,stopAccepted:true,acceptedExactlyOnce:true,spinPosts:clicks()-requestBefore,roundsAccepted:rounds.length-acceptedBefore,balance:money(balance),diagnostics:settled});
  phase='blur';
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  const blurred=await diagnostic();
  assert(blurred.audioNodes===0&&blurred.audioSuspended,'BLUR_DID_NOT_STOP_AUDIO');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(200);
  const focused=await diagnostic();
  reports.push({phase,status:'PASS',audioNodesAfterBlur:blurred.audioNodes,suspendedAfterBlur:blurred.audioSuspended,suspendedAfterFocus:focused.audioSuspended,audibilityMeasured:false});
 }catch(error){
  reports.push({phase,status:'FAIL',failure:String(error.message||error),bodyState:await page.evaluate(()=>document.body?.dataset.state).catch(()=>null),bodyText:(await page.locator('body').innerText().catch(()=>'' )).slice(0,4000),diagnostics:await diagnostic().catch(e=>({error:String(e)}))});
  await capture('failure-'+phase).catch(()=>{});
 }
 const result={schema:'zplay/browser-fixture-qa/v2',recordedAt:new Date().toISOString(),game:data.name,release:data.release,viewport,reports,screenshots,errors,assetFailures:failures,requests,blocked,acceptedFixtureRounds:rounds.length,fixtureSpinPosts:submittedTokens.length,uniqueFixtureTokens:new Set(submittedTokens).size,mediaFiles:mediaCache.size,mediaBytes,productionTransactions:0,limitations:['Isolated mocked ETB wallet and response bodies; not authenticated production acceptance.','Media fetched read-only from public deployment and verified by SHA256 and byte length.','Captured screenshots are evidence only, never runtime imagery.','Audio state and source-node lifetime verified; human audibility not measured.']};
 await context.close();return result;
}

