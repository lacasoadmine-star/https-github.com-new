import {getCountries,parsePhoneNumberFromString} from 'libphonenumber-js/min';
import {CsaWalletError} from './contract.mjs';
const countries=new Set(getCountries()),names=new Map();
const cleanName=value=>value.normalize('NFKD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase();
const display=new Intl.DisplayNames(['en'],{type:'region'});
for(const code of countries)names.set(cleanName(display.of(code)),code);
export function contactCountry(value){
 if(typeof value!=='string'||!value.trim())return null;
 const code=value.trim().toUpperCase();return countries.has(code)?code:names.get(cleanName(value))||null;
}
export function contactPhone(value,country){
 if(typeof value!=='string'||value.length>40||!/^\+?[0-9\s().-]+$/.test(value.trim()))return '';
 const text=value.trim().replace(/^00/,'+');
 for(const input of[text,...(!text.startsWith('+')?['+'+text]:[])]){
  try{const parsed=parsePhoneNumberFromString(input,country||undefined);if(parsed?.isPossible()&&/^\+[1-9]\d{6,14}$/.test(parsed.number))return parsed.number;}catch{}
 }
 return '';
}
const email=value=>typeof value==='string'&&value.trim().length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())?value.trim():'';
const own=(o,key)=>Object.hasOwn(o,key);
export function playerContacts(profile,existing={},submitted={}){
 const country=(own(submitted,'country')?contactCountry(submitted.country):contactCountry(profile.country)||contactCountry(existing.country));
 // The existing Login/Register itself labels national numbers with +251.
 // This is a phone parsing context, not an invented residence country.
 const hasCountry=[submitted.country,profile.country,existing.country].some(v=>typeof v==='string'&&v.trim());
 const phoneCountry=country||(!hasCountry?'ET':null);
 const emails=own(submitted,'email')?[submitted.email]:[profile.email,existing.email];
 const phones=own(submitted,'phone')?[submitted.phone]:[profile.phone,existing.phone,profile.username];
 const actualEmail=emails.map(email).find(Boolean)||'',actualPhone=phones.map(v=>contactPhone(v,phoneCountry)).find(Boolean)||'';
 // Phone/password accounts do not acquire an extra local email requirement.
 // Omit an absent email upstream; the provider decides its own contact policy.
 // Explicit invalid submitted values are still refused rather than invented.
 const invalidEmail=own(submitted,'email')&&submitted.email!==''&&!actualEmail;
 if(!actualPhone||invalidEmail){
  const error=new CsaWalletError('PLAYER_CONTACT_REQUIRED',422);
  // Only authenticated profile handling returns these actual account values.
  error.profile={email:actualEmail,phone:actualPhone};error.missing=[...(invalidEmail?['email']:[]),...(!actualPhone?['phone']:[])];throw error;
 }
 return{email:actualEmail,phone:actualPhone,country};
}
