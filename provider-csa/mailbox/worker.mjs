import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers';
import PostalMime from 'postal-mime';
import {PREFIX,MAX_MESSAGES,RETENTION_MS,playerId,domainName,addressFor,playerForAddress,mailboxAction,cleanMail} from './core.mjs';
const digest=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');
export class PlayerInbox extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;this.sql.exec('CREATE TABLE IF NOT EXISTS owner (singleton INTEGER PRIMARY KEY CHECK(singleton=1), player_id TEXT NOT NULL, address TEXT NOT NULL)');this.sql.exec('CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, title TEXT NOT NULL, message TEXT NOT NULL, created_at INTEGER NOT NULL, read_at INTEGER, archived INTEGER NOT NULL DEFAULT 0)');}
 owner(id){const owner=this.sql.exec('SELECT player_id,address FROM owner WHERE singleton=1').toArray()[0];if(!owner||owner.player_id!==playerId(id))throw Error('MAILBOX_NOT_PROVISIONED');return owner;}
 async provision(id,domain){playerId(id);const address=addressFor(id,domain);this.sql.exec('INSERT OR IGNORE INTO owner(singleton,player_id,address) VALUES(1,?,?)',id,address);if(this.owner(id).address!==address)throw Error('MAILBOX_IDENTITY_CONFLICT');return {address};}
 prune(now=Date.now()){this.sql.exec('DELETE FROM messages WHERE created_at < ?',now-RETENTION_MS);this.sql.exec('DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY created_at DESC,id DESC LIMIT ?)',MAX_MESSAGES);}
 async scheduleExpiry(){const first=this.sql.exec('SELECT min(created_at) AS first FROM messages').toArray()[0]?.first;if(first!==null&&first!==undefined)await this.ctx.storage.setAlarm(first+RETENTION_MS+1);}
 async deliver(id,record){this.owner(id);if(typeof record.id!=='string'||!new RegExp('^'+PREFIX+'[a-f0-9]{64}$').test(record.id))throw Error('INVALID_MAIL_ID');const now=Date.now();this.sql.exec('INSERT OR IGNORE INTO messages(id,title,message,created_at) VALUES(?,?,?,?)',record.id,record.title.slice(0,180),record.message.slice(0,6400),now);this.prune(now);await this.scheduleExpiry();return {accepted:true};}
 async notifications(id,action){this.owner(id);const op=mailboxAction(action),now=Date.now();
  if(op?.action==='read_all')this.sql.exec('UPDATE messages SET read_at=coalesce(read_at,?)',now);
  if(op?.action==='archive_all')this.sql.exec('UPDATE messages SET archived=1');
  if(op?.action==='read')this.sql.exec('UPDATE messages SET read_at=coalesce(read_at,?) WHERE id=?',now,op.id);
  if(op?.action==='archive')this.sql.exec('UPDATE messages SET archived=1 WHERE id=?',op.id);
  if(op?.action==='restore')for(const key of op.ids)this.sql.exec('UPDATE messages SET archived=0 WHERE id=?',key);
  this.prune(now);return this.sql.exec('SELECT id,title,message,created_at,read_at FROM messages WHERE archived=0 ORDER BY created_at DESC,id DESC LIMIT ?',MAX_MESSAGES).toArray().map(r=>({...r,kind:'provider_mail',created_at:new Date(r.created_at).toISOString(),read_at:r.read_at?new Date(r.read_at).toISOString():null}));
 }
 async alarm(){this.prune();await this.scheduleExpiry();}
}
export class PlayerContacts extends WorkerEntrypoint {
 #inbox(id){return this.env.INBOX.get(this.env.INBOX.idFromName(playerId(id)));}
 async provision(id){if(this.env.MAIL_TRANSPORT_READY!=='true')throw Error('MAILBOX_TRANSPORT_UNVERIFIED');return this.#inbox(id).provision(id,domainName(this.env.MAIL_DOMAIN));}
 async notifications(id,action){return this.#inbox(id).notifications(id,action);}
}
export default {
 fetch(){return new Response('Not found',{status:404});},
 async email(message,env){
  let id;try{id=playerForAddress(message.to,env.MAIL_DOMAIN);}catch{message.setReject('Unknown account inbox');return;}
  if(message.rawSize>256*1024){message.setReject('Account messages are limited to 256 KB');return;}
  const raw=await new Response(message.raw).arrayBuffer(),parsed=await PostalMime.parse(raw),content=cleanMail(parsed);
  // Message IDs are scoped to the actual recipient; one player's replay never
  // replaces or marks another player's message. Unknown recipients are refused.
  const key=await digest([message.to.toLowerCase(),message.from,parsed.messageId||'',content.title,content.message].join('\n'));
  try{await env.INBOX.get(env.INBOX.idFromName(id)).deliver(id,{id:PREFIX+key,...content});}catch(error){if(error.message.includes('MAILBOX_NOT_PROVISIONED')){message.setReject('Unknown account inbox');return;}throw error;}
 }
};
