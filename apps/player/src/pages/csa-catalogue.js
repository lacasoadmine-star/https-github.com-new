import { providerLinks } from "./provider-demo-links.js";
// Read-only staging catalogue. No credentials, sessions, bets or wallet requests.
const LIMIT = 4000;
const priority = g => {
  const key = (g.studio + " " + g.studio_name).toLowerCase().replace(/[^a-z]/g,"");
  return key.includes("smartsoft") ? 0 : key.includes("pragmaticplay") ? 1 : 2;
};
const field = (v,n=200) => typeof v === "string" ? v.trim().slice(0,n) : "";
const httpsImage = v => {
  try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password ? u.href : ""; }
  catch { return ""; }
};
export function prepareCatalogue(payload) {
  if (!payload || !Array.isArray(payload.games)) throw new Error("Expected CSA JSON with a games array.");
  if (payload.games.length > 100000) throw new Error("Catalogue exceeds import limit.");
  const ids = new Set(), valid = [];
  let rejected = 0;
  for (const raw of payload.games) {
    const game_id = field(raw?.game_id,128), name = field(raw?.name);
    const studio = field(raw?.studio,128), studio_name = field(raw?.studio_name) || studio;
    if (!game_id || !name || !studio || ids.has(game_id)) { rejected++; continue; }
    ids.add(game_id);
    valid.push({game_id,name,studio,studio_name,category:field(raw.category,64)||"other",
      demo:raw.demo === true,mobile:raw.mobile === true,
      source:field(raw.source_url,1000),id_kind:raw.id_kind==="local_discovery"?"local_discovery":"catalogue",status:"pending_review",
      image:httpsImage(raw.images?.portrait)||httpsImage(raw.images?.square)||httpsImage(raw.images?.landscape)});
  }
  valid.sort((a,b)=>priority(a)-priority(b)||a.studio_name.localeCompare(b.studio_name)||a.name.localeCompare(b.name));
  const priorityCount = valid.filter(g=>priority(g)<2).length;
  return {games:valid.slice(0,Math.max(LIMIT,priorityCount)),available:valid.length,rejected,priorityCount,
    sourceTotal:Number.isSafeInteger(payload.total)&&payload.total>=0?payload.total:null};
}
export function filterCatalogue(games, query="", studio="", category="") {
  const q=query.trim().toLowerCase();
  return games.filter(g=>(!studio||g.studio===studio)&&(!category||g.category===category)&&
    (!q||[g.name,g.game_id,g.studio_name].some(v=>v.toLowerCase().includes(q))));
}
export function mountCsaCatalogue(root) {
  if (!root) return;
  root.innerHTML = `<style>
    .csa-stage {max-width:100%;} .csa-stage .csa-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:10px}
    .csa-stage .csa-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr));gap:10px}
    .csa-stage .csa-card{background:#1b241c;border:1px solid #3d5240;border-radius:12px;padding:10px;min-width:0;overflow-wrap:anywhere}
    .csa-stage .csa-art{aspect-ratio:4/3;display:grid;place-items:center;background:#10150f;border-radius:8px;color:#9bb596;overflow:hidden;text-align:center;font-size:.8rem}
    .csa-stage .csa-art img{width:100%;height:100%;object-fit:contain}
    .csa-stage .csa-card button{width:100%;background:#39443a;color:#c8d0c4;cursor:not-allowed}
    .csa-stage .csa-launch{display:block;padding:12px 8px;margin-top:10px;text-align:center;background:#d6ff4a;color:#14200f;border-radius:10px;font-weight:700;text-decoration:none;overflow-wrap:anywhere}
    .csa-stage .csa-source{display:block;margin-top:8px;color:#d6ff4a;font-size:.85rem}
    @media(max-width:480px){.csa-stage .csa-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.csa-stage .csa-card{padding:8px}.csa-stage h3{font-size:1rem}}
    .csa-stage input[type=checkbox]{width:auto} .csa-stage small{color:#aabb9c}
  </style><section class="csa-stage"><p><strong>PROVIDER DEMOS — NO REAL-MONEY API</strong></p>
  <p>Import an authorised CSA or public-provider metadata export (JSON). SmartSoft Gaming and Pragmatic Play are prioritised; up to 4,000 games, or all priority titles if they exceed 4,000. Published provider demo links open externally for testing only. No real-money game or wallet activity is enabled.</p>
  <button type="button" data-discovery>Load public provider catalogue</button>
  <label>Catalogue JSON <input data-file type="file" accept=".json,application/json"></label>
  <label><input data-images type="checkbox"> Load external catalogue images (sends image requests to their hosts)</label>
  <p data-status role="status">Loading the public provider catalogue…</p>
  <div class="csa-filters"><label>Search <input data-search placeholder="Name, provider or game ID"></label>
  <label>Provider <select data-studio><option value="">All providers</option></select></label>
  <label>Category <select data-category><option value="">All categories</option></select></label></div>
  <p data-count></p><div class="csa-grid" data-grid></div>
  <button type="button" data-more hidden>Show more</button>
  <p><a href="/player/casino">Back to existing casino</a></p></section>`;
  const el = s=>root.querySelector(s);
  let games=[], shown=48, loadImages=false;
  const search=el("[data-search]"), studio=el("[data-studio]"), category=el("[data-category]"), status=el("[data-status]");
  function options(select,items,first) {
    select.replaceChildren(new Option(first,""));
    for (const [id,name] of items) select.add(new Option(name,id));
  }
  function render() {
    const list=filterCatalogue(games,search.value,studio.value,category.value);
    el("[data-count]").textContent=list.length+" matching games · "+games.length+" imported · "+games.filter(g=>providerLinks(g).demo).length+" published demo links (untested)";
    const grid=el("[data-grid]");grid.replaceChildren();
    for(const g of list.slice(0,shown)) {
      const card=document.createElement("article");card.className="csa-card";
      const art=document.createElement("div");art.className="csa-art";art.textContent="Artwork not loaded";
      if(loadImages&&g.image) {
        const img=document.createElement("img");img.alt=g.name;img.loading="lazy";img.referrerPolicy="no-referrer";
        img.addEventListener("error",()=>{art.textContent="Artwork unavailable";},{once:true});
        img.src=g.image;art.replaceChildren(img);
      }
      const name=document.createElement("h3");name.textContent=g.name;
      const meta=document.createElement("p");meta.textContent=g.studio_name+" · "+g.category;
      const id=document.createElement("small");id.textContent=(g.id_kind==="local_discovery"?"Local discovery ID: ":"Catalogue ID: ")+g.game_id+" · "+(g.demo?"Demo listed; unverified":"Demo not verified");
      const links=providerLinks(g);
      card.append(art,name,meta,id);
      if(links.demo){
        const launch=document.createElement("a");launch.className="csa-launch";launch.href=links.demo;
        launch.target="_blank";launch.rel="noopener noreferrer";launch.referrerPolicy="no-referrer";
        launch.textContent=links.status==="published_demo_page"?"Open official demo page":"Open official demo";card.append(launch);
        const notice=document.createElement("p");notice.textContent="Published link; gameplay not yet verified.";card.append(notice);
      }else{
        const button=document.createElement("button");button.type="button";button.disabled=true;button.textContent="PLAY — pending review";card.append(button);
      }
      if(links.catalogue){
        const source=document.createElement("a");source.className="csa-source";source.href=links.catalogue;
        source.target="_blank";source.rel="noopener noreferrer";source.referrerPolicy="no-referrer";
        source.textContent="Official provider catalogue";card.append(source);
      }
      grid.append(card);
    }
    el("[data-more]").hidden=list.length<=shown;
  }
  function applyCatalogue(payload) {
    const result=prepareCatalogue(payload);
    games=result.games; shown=48; search.value="";
    options(studio,[...new Map(games.map(g=>[g.studio,g.studio_name]))].map(([id,name])=>[id,name+" ("+games.filter(g=>g.studio===id).length+")"]),"All providers ("+games.length+")");
    options(category,[...new Set(games.map(g=>g.category))].sort().map(c=>[c,c]),"All categories");
    status.textContent=games.length+" selected from "+result.available+" valid records; "+result.priorityCount+" priority titles; "+result.rejected+" duplicate/invalid records skipped."+
      (result.sourceTotal!==null?" Export reports "+result.sourceTotal+" total.":"")+
      (games.length<4000?" Fewer than 4,000 valid games supplied.":"")+" Playability and ETB support remain unverified.";
    render();
  }
  async function loadDiscovery(){
    const button=el("[data-discovery]");button.disabled=true;
    try {
      const response=await fetch("/player/catalogues/provider-discovery.json",{credentials:"same-origin"});
      if(!response.ok)throw new Error("Catalogue not available.");
      applyCatalogue(await response.json());
    }catch(err){status.textContent="Discovery load failed; previous catalogue retained. "+err.message;}
    finally{button.disabled=false;}
  }
  el("[data-discovery]").addEventListener("click",loadDiscovery);
  el("[data-file]").addEventListener("change",async e=>{
    const file=e.target.files?.[0];if(!file)return;
    try {
      if(file.size>30*1024*1024)throw new Error("File exceeds 30 MB.");
      applyCatalogue(JSON.parse(await file.text()));
    }catch(err){status.textContent="Import failed; previous catalogue retained. "+err.message;}
  });
  for(const input of [search,studio,category]) input.addEventListener("input",()=>{shown=48;render();});
  el("[data-images]").addEventListener("change",e=>{loadImages=e.target.checked;render();});
  el("[data-more]").addEventListener("click",()=>{shown+=48;render();});
  render();
  void loadDiscovery();
}
