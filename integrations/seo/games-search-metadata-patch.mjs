/**
 * Targeted Games SEO metadata patch, baseline live provider version:
 * ca541c87-8ed4-4244-bc8b-6bb4d76ab7e1
 *
 * No changes to game paths, wallet, HMAC, provider accounts, spins, Player
 * or Agent core Workers. Dashboard asset-only patch with cache-bust refs.
 */
export const BASELINE_VERSION='ca541c87-8ed4-4244-bc8b-6bb4d76ab7e1';
export const OLD_REV='play-direct-20261207-r3';
export const NEW_REV='games-brand-20261207-r4';
export const EXPECTED_REFS={
 'worker.mjs':7,
 'assets.mjs':6,
 'play-shell.mjs':4,
 'dashboard-patch.mjs':2
};
export const GAMES_META="function installGamesSearchMetadata(){\n if(location.pathname!=='/'||new URLSearchParams(location.search).get('view')!=='games')return;\n const expected='Superwin | All Games';\n const desc='Superwin games: explore the Player catalog, browse studios and sign in to your ETB account.';\n const canonical='https://superwinn.net/?view=games';\n function setMeta(selector,tag,attrName,attrValue,content){\n  let node=document.head.querySelector(selector);\n  if(!node){node=document.createElement(tag);node.setAttribute(attrName,attrValue);document.head.append(node);}\n  node.setAttribute('content',content);\n }\n function apply(){\n  if(location.pathname!=='/'||new URLSearchParams(location.search).get('view')!=='games')return;\n  if(document.title!==expected)document.title=expected;\n  setMeta('meta[name=\"description\"]','meta','name','description',desc);\n  setMeta('meta[property=\"og:site_name\"]','meta','property','og:site_name','Superwin');\n  setMeta('meta[property=\"og:title\"]','meta','property','og:title',expected);\n  let link=document.head.querySelector('link[rel=\"canonical\"]');\n  if(!link){link=document.createElement('link');link.rel='canonical';document.head.append(link);}\n  link.href=canonical;\n  let icon=document.head.querySelector('link[rel=\"icon\"]');\n  if(!icon){icon=document.createElement('link');icon.rel='icon';icon.type='image/png';document.head.append(icon);}\n  icon.href='/favicon.png';\n  let manifest=document.head.querySelector('link[rel=\"manifest\"]');\n  if(!manifest){manifest=document.createElement('link');manifest.rel='manifest';document.head.append(manifest);}\n  manifest.href='/site.webmanifest';\n }\n apply();\n const titleNode=document.head.querySelector('title');\n if(titleNode&&typeof MutationObserver==='function'){\n  const observer=new MutationObserver(()=>{\n   if(location.pathname!=='/'||new URLSearchParams(location.search).get('view')!=='games'){\n    observer.disconnect();\n    return;\n   }\n   apply();\n  });\n  observer.observe(titleNode,{childList:true,characterData:true,subtree:true});\n }\n}\ninstallGamesSearchMetadata();";
function once(text,needle,replacement){
 const parts=text.split(needle);
 if(parts.length!==2)throw new Error('Source drift: '+needle);
 return parts.join(replacement);
}
export function patchGamesSEO(modules){
 if(!modules||Object.keys(modules).length!==26)throw new Error('Unexpected modules');
 const copy={...modules};
 for(const [name,expected] of Object.entries(EXPECTED_REFS))
  if((copy[name]?.split(OLD_REV).length-1)!==expected)
   throw new Error('Asset manifest drift '+name);
 const prefix='export const assets=';
 if(!copy['assets.mjs']?.startsWith(prefix))throw new Error('Assets export drift');
 const assets=JSON.parse(copy['assets.mjs'].slice(prefix.length).trim().replace(/;$/,''));
 if(Object.keys(assets).length!==19)throw new Error('Asset manifest size drift');
 const dashboard=assets['dashboard-r3.mjs'].body;
 if(dashboard.includes('installGamesSearchMetadata'))throw new Error('Already patched');
 if(!dashboard.includes("function openDetails(game,opener){void beginPlay(game.accountPath)"))
  throw new Error('Play callback drift');
 assets['dashboard-r3.mjs'].body=once(dashboard,
  'export function createDashboard({',
  GAMES_META+'\nexport function createDashboard({');
 copy['assets.mjs']=prefix+JSON.stringify(assets)+';';
 for(const name of Object.keys(EXPECTED_REFS)){
  copy[name]=copy[name].replaceAll(OLD_REV,NEW_REV);
  if(copy[name].includes(OLD_REV))throw new Error('Stale revision: '+name);
 }
 for(const gate of ["registeredWalletUrl===existingWalletUrl",
  "registeredWalletUrl==='https://superwinn.net/api/csa/wallet'",
  "Number(account.credit)>0","walletReady!==true","currency!=='ETB'"])
  if(!copy['play-context.mjs'].includes(gate))throw new Error('Wallet gate drift');
 return copy;
}
