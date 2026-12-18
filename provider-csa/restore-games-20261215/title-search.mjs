// Apply only to the public index of the current provider catalogue. The
// listing and every URL still use the enabled game ID from the provider.
export function titleSearch(source) {
 const before="const plain=filter==='all'&&!q&&!type";
 const lookup='(!q||searchText(r).includes(q))';
 if(source.split(before).length!==2||source.split(lookup).length!==2)
   throw Error('Unexpected catalogue search');
 const code=String.raw`const titleKey=q.length>=3?q.replace(/[\s_-]+/gu,''):'';
 const matches=row=>{
  if(!q||searchText(row).includes(q))return true;
  if(!titleKey)return false;
  // Only whole titles gain separator-insensitive matching. Do not merge
  // similarly named variants or overwrite the ordinary partial search.
  row.titleKey??=row.g.name.normalize('NFKC').toLocaleLowerCase().replace(/[\s_-]+/gu,'');
  return row.titleKey===titleKey;
 };
 `;
 return source.replace(before,code+before).replace(lookup,'matches(r)');
}

export function titles200(live){
 return {...live,'catalogue.mjs':titleSearch(live['catalogue.mjs'])};
}
