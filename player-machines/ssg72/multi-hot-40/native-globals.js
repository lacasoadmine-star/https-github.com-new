// The provider's display code reads these configuration globals. Its remote
// gameplay, retry, analytics, SignalR and integration clients are excluded.
let gameCurrency=JSON.parse(document.getElementById('Currency').value);
let fixedIndex=gameCurrency.FractionDigit,currency=gameCurrency.CurrencyCode;
let shouldBetBeDelayed=false,shouldBetBeDelayedTime=3000;
let betValues=JSON.parse(document.getElementById('BetValues').value);
let mobileDevice=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
document.getElementById('m40-mobile-style').media=mobileDevice?'all':'not all';
for(const selector of ['.game-sound-bt','.game-music-bt'])document.querySelector(selector).classList.add('active');
let PostEventAllow=true,PostDoubleIndex=0;
var globalParams={CURRENCYCODE:'ETB'};
let GameVersion='superwin-m40-20261201';
window.m40NativeReady=new Promise(resolve=>window.m40ResolveNative=resolve);
function LastState(){return window.m40NativeReady.then(api=>api.load());}
function PostEvent(eventId,option){return window.m40NativeReady.then(api=>api.postEvent(eventId,option));}
function PostCustomEvent(option){return window.m40NativeReady.then(api=>api.customEvent(option));}
function PostStat(){/* Provider analytics are not part of the machine. */}
function GetJackpotInfo(){/* M40 has no jackpot. */}
function leaveGame(){window.top.location.assign('/');}
function SlotRequestFail(){window.m40NativeReady.then(api=>api.fail(Error('Connection interrupted. Confirm the saved round.')));}
// No cross-frame message can trigger a control, account refresh or wager.
window.addEventListener('message',event=>event.stopImmediatePropagation(),true);
