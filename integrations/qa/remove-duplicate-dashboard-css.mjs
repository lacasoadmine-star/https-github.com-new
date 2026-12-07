/**
 * Safe presentation-only patch for the deployed SUPERWIN provider Worker.
 *
 * Exact source baseline: Cloudflare Worker "superwin-studio-provider"
 * version 0dfb4337-ca5b-49f6-8fc3-58d55aabe9b9 (Dec 6, 2026).
 * The live Player page already contains one dashboard-r3.css <link>.
 * The old source appends an identical second <link> dynamically.
 *
 * This operation patches dashboard-patch.mjs only. All other 25 modules,
 * session/player authentication, wallet handlers, CSA keys and game assets
 * must remain byte-for-byte unchanged.
 *
 * If runtime checks fail, rollback the Worker to version above at 100%.
 */
export const BASELINE_VERSION='0dfb4337-ca5b-49f6-8fc3-58d55aabe9b9';
export const TARGET_WORKER='superwin-studio-provider';
const replacements=[
 [
  "const dashboardStyle=document.createElement('link');dashboardStyle.rel='stylesheet';dashboardStyle.href='/csa-assets-r3/dashboard-r3.css?v=unified-back-20261206-r8';dashboardStyle.dataset.csaDashboard='fast-v1';document.head.append(dashboardStyle);\n",
  ''
 ],
 [
  "result=replaceOnce(result,'document.head.append(style);','document.head.append(style,dashboardStyle);');",
  "result=replaceOnce(result,'document.head.append(style);','document.head.append(style);');"
 ],
 [
  "result=replaceOnce(result,'style.remove();root?.remove();shortcut?.remove();','style.remove();dashboardStyle.remove();dashboard?.dispose();root?.remove();');",
  "result=replaceOnce(result,'style.remove();root?.remove();shortcut?.remove();','style.remove();dashboard?.dispose();root?.remove();');"
 ]
];
export function removeRedundantDashboardStylesheet(modules){
 if(!Array.isArray(modules)||modules.length!==26)throw Error('Unexpected module manifest');
 const names=modules.map(x=>x.name);
 if(new Set(names).size!==26||!names.includes('dashboard-patch.mjs'))throw Error('Unexpected modules');
 return modules.map(module=>{
  if(module.name!=='dashboard-patch.mjs')return module;
  let s=module.content;
  if(typeof s!=='string')throw Error('Decode JavaScript before applying patch');
  for(const [before,after]of replacements){
   const chunks=s.split(before);
   if(chunks.length!==2)throw Error('Source drift: dashboard stylesheet');
   s=chunks.join(after);
  }
  if(s.includes('dashboardStyle'))throw Error('Incomplete cleanup');
  return {...module,content:s};
 });
}
