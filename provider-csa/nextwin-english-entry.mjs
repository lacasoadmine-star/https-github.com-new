export function addEnglishEntry(source){
 const anchor='const e=new URL(a.url).pathname,o=c.STUDIO_GAMES;';
 if(typeof source!=='string'||source.split(anchor).length!==2||source.includes('nextwin-en-entry-r1'))throw Error('PLAYER_WRAPPER_SOURCE_CHANGED');
 const insertion='if(e==="/en"||e==="/en/"){/*nextwin-en-entry-r1*/if(!["GET","HEAD"].includes(a.method))return new Response("Method not allowed",{status:405});const u=new URL(a.url);u.pathname="/";return d(r).fetch(new Request(u,a),c,h)}';
 return source.replace(anchor,anchor+insertion);
}
