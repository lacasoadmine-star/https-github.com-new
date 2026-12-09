export const PREFIX='provider-mail:',MAX_MESSAGES=30,MAX_BODY=6000,RETENTION_MS=30*86400000;
export function playerId(value){if(typeof value!=='string'||!/^zplay_[a-f0-9]{48}$/.test(value))throw Error('INVALID_MAILBOX_PLAYER');return value;}
export function domainName(value){if(value!=='players.superwinn.net')throw Error('MAILBOX_DOMAIN_NOT_CONFIGURED');return value;}
export function addressFor(id,domain){return 'game+'+playerId(id).slice(6)+'@'+domainName(domain);}
export function playerForAddress(value,domain){const suffix='@'+domainName(domain);if(typeof value!=='string'||!value.toLowerCase().endsWith(suffix))throw Error('MAILBOX_RECIPIENT_INVALID');const part=value.toLowerCase().slice(0,-suffix.length);if(!/^game\+[a-f0-9]{48}$/.test(part))throw Error('MAILBOX_RECIPIENT_INVALID');return playerId('zplay_'+part.slice(5));}
export function mailboxAction(value){
 if(value===undefined)return null;
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['action','id','ids','read_all'].includes(k)))throw Error('INVALID_MAILBOX_ACTION');
 const action=value.read_all===true?'read_all':value.action;
 if(!['read_all','archive_all','read','archive','restore'].includes(action))throw Error('INVALID_MAILBOX_ACTION');
 const valid=id=>typeof id==='string'&&new RegExp('^'+PREFIX+'[a-f0-9]{64}$').test(id);
 if(['read','archive'].includes(action)&&!valid(value.id))throw Error('INVALID_MAILBOX_ACTION');
 if(action==='restore'&&(!Array.isArray(value.ids)||value.ids.length>100||value.ids.some(id=>!valid(id))))throw Error('INVALID_MAILBOX_ACTION');
 return {action,...(value.id?{id:value.id}:{}),...(action==='restore'?{ids:[...new Set(value.ids)]}:{} )};
}
export function cleanMail(parsed){
 // The native notification renderer displays text, never MIME HTML or links.
 const subject=String(parsed?.subject||'Game message').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,180);
 const text=String(parsed?.text||'This message contains HTML only. Contact support for its contents.').replace(/\u0000/g,'').slice(0,MAX_BODY);
 const from=String(parsed?.from?.address||'').replace(/[\r\n\u0000]/g,'').slice(0,254);
 return {title:subject,message:(from?'From: '+from+'\n\n':'')+text};
}
