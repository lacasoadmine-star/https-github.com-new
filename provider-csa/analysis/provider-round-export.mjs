import{providerRequest}from'../api.mjs';
const player=value=>typeof value==='string'&&/^[A-Za-z0-9_.@-]{1,64}$/.test(value);
function utc(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value))throw Error('UTC_WINDOW_REQUIRED');
 const date=new Date(value.replace(' ','T')+'Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,19)!==value.replace(' ','T'))throw Error('INVALID_UTC_DATE');return date.getTime();
}
/** Uses only the documented account-authenticated GET round-history API.
 * No sessions, bets, wallet callback, profile edit or provider settings write.
 */
export async function exportOfficialRounds({playerId,from,to,maxPages=10},{env=process.env,fetcher=fetch,now=Date.now}={}){
 if(!player(playerId))throw Error('PROVIDER_PLAYER_ID_REQUIRED');
 const first=utc(from),last=utc(to);
 if(first>last||last-first>31*86400000||last>now())throw Error('INVALID_HISTORY_WINDOW');
 if(!Number.isSafeInteger(maxPages)||maxPages<1||maxPages>20)throw Error('INVALID_PAGE_LIMIT');
 const pages=[];let total=null,offset=0;
 for(let page=0;page<maxPages;page++){
  const query=Object.entries({currency:'ETB',from,to,limit:500,offset}).map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(v)).join('&');
  const path='/v1/players/'+encodeURIComponent(playerId)+'/rounds?'+query;
  const value=await providerRequest(env,'GET',path,undefined,{fetcher,now:now()});
  if(value?.player_id!==playerId||!Array.isArray(value.rounds)||value.rounds.length>500||!Number.isSafeInteger(value.total)||value.total<0)throw Error('INVALID_ROUND_HISTORY_RESPONSE');
  if(total!==null&&total!==value.total)throw Error('ROUND_HISTORY_CHANGED_REEXPORT');total=value.total;
  if(offset+value.rounds.length>total)throw Error('INVALID_ROUND_HISTORY_TOTAL');
  if(!value.rounds.length&&offset<total)throw Error('INCOMPLETE_HISTORY_PAGE');
  pages.push({player_id:playerId,rounds:value.rounds});offset+=value.rounds.length;
  if(offset>=total)break;
 }
 return{privateAccountData:true,productionMutations:0,window:{from,to,currency:'ETB'},paginationComplete:offset===total,
  consistentDatabaseSnapshotGuaranteed:false,reportedTotal:total,returnedRows:offset,nextOffset:offset<total?offset:null,exports:pages};
}
