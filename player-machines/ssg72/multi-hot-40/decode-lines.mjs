// Decode M40's forty public line-art frames. No provider program, RNG or wallet.
// The caller supplies PNG RGBA only after verifying its observed content hash.
export async function decodeM40LineArt(reference,readAtlas){
 if(reference?.title!=='Multi Hot40'||typeof readAtlas!=='function')throw Error('M40_LINE_REFERENCE');
 const json=reference.resources.filter(r=>r.atlasSize&&Array.isArray(r.visualFrames)),lines=new Map(),cache=new Map();
 for(const atlas of json)for(const frame of atlas.visualFrames){
  const match=/^Box\/Line\/([1-9][0-9]?)$/.exec(frame.name);if(!match)continue;const id=Number(match[1]);
  if(id>40||lines.has(id))throw Error('M40_LINE_IDENTITY');
  const png=reference.resources.find(p=>p.url===atlas.url.replace(/\.json$/,'.png'));
  if(!png||!/^[a-f0-9]{64}$/.test(png.sha256))throw Error('M40_LINE_PNG_REQUIRED');
  lines.set(id,{...frame,atlas,png});
 }
 if(lines.size!==40)throw Error('M40_COMPLETE_LINE_ART_REQUIRED');
 const first=lines.get(1),width=first.sourceSize.w,height=first.sourceSize.h;
 const rows=[1,2,3,4].map(id=>{const f=lines.get(id);if(f.sourceSize.w!==width||f.sourceSize.h!==height||f.frame.w<f.frame.h*30)throw Error('M40_ROW_ANCHOR');return f.spriteSourceSize.y+f.frame.h/2;});
 const gap=Math.min(...rows.slice(1).map((y,i)=>y-rows[i]));if(gap<100)throw Error('M40_ROW_SPACING');
 const anchors=padding=>Array.from({length:5},(_,i)=>first.spriteSourceSize.x+padding+(first.frame.w-1-2*padding)*i/4);
 async function rgba(frame){if(cache.has(frame.png.url))return cache.get(frame.png.url);
  const image=await readAtlas(frame.png);
  if(image.width!==frame.atlas.atlasSize.w||image.height!==frame.atlas.atlasSize.h||image.data.length!==image.width*image.height*4)throw Error('M40_ATLAS_DIMENSIONS');
  cache.set(frame.png.url,image);return image;
 }
 function alpha(image,f,x,y){
  const lx=x-f.spriteSourceSize.x,ly=y-f.spriteSourceSize.y;
  if(lx<0||ly<0||lx>=f.frame.w||ly>=f.frame.h)return 0;
  const px=f.frame.x+(f.rotated?f.frame.h-1-ly:lx),py=f.frame.y+(f.rotated?lx:ly);
  if(px<0||py<0||px>=image.width||py>=image.height)throw Error('M40_ATLAS_CROP');
  return image.data[(py*image.width+px)*4+3];
 }
 function measure(image,f,column){
  const observations=[];let maximumAlpha=0;
  for(let y=0;y<height;y++)for(let dx=-12;dx<=12;dx++){const a=alpha(image,f,Math.round(column)+dx,y);if(a){observations.push([y,a]);maximumAlpha=Math.max(maximumAlpha,a);}}
  const threshold=Math.max(2,Math.ceil(maximumAlpha*.45)),byRow=new Map();let weight=0;
  for(const[y,a]of observations)if(a>=threshold){byRow.set(y,(byRow.get(y)||0)+a);weight+=a;}
  const samples=[...byRow].sort((a,b)=>a[0]-b[0]);
  if(!weight)throw Error('M40_LINE_COLUMN_EMPTY:'+f.name+':'+Math.round(column)+':alpha='+maximumAlpha);let cumulative=0,centre=null;
  for(const[y,w]of samples){cumulative+=w;if(cumulative>=weight/2){centre=y;break;}}
  const distances=rows.map(y=>Math.abs(y-centre)),distance=Math.min(...distances),row=distances.indexOf(distance);
  if(distance>gap*.22||distances.filter(d=>d===distance).length!==1)throw Error('M40_LINE_AMBIGUOUS_ROW');
  return{row,y:centre,distance,maximumAlpha,threshold};
 }
 const paths=[],measurements=[];let maximumDeviationPixels=0;
 for(let id=1;id<=40;id++){const frame=lines.get(id);if(frame.sourceSize.w!==width||frame.sourceSize.h!==height)throw Error('M40_LINE_SOURCE_SIZE');
  const image=await rgba(frame),probes=[4,6,8].map(p=>anchors(p).map(x=>measure(image,frame,x))),path=probes[1].map(p=>p.row);
  if(probes.some(p=>p.some((point,c)=>point.row!==path[c])))throw Error('M40_LINE_PROBE_DISAGREEMENT');
  maximumDeviationPixels=Math.max(maximumDeviationPixels,...probes.flat().map(p=>p.distance));paths.push(path);
  measurements.push({lineId:id,points:probes[1],atlasSha256:frame.png.sha256,metadataSha256:frame.atlas.sha256});
 }
 if(new Set(paths.map(p=>p.join(','))).size!==40)throw Error('M40_DUPLICATE_DECODED_PATH');
 return{schema:'superwin/m40-public-line-art-decode/v1',geometryOnly:true,paths,rowCentres:rows,columnCentres:anchors(6),
  probeCountPerColumn:3,maximumDeviationPixels,measurements,providerProbabilityVerified:false,completedGame:false};
}
