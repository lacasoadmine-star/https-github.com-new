import {withGuestEntryPlay,oldAsset,originalDirectoryScript} from './wrapper.mjs';
export default withGuestEntryPlay({async fetch(request){
 const url=new URL(request.url);
 if(request.method==='POST')return Response.json({error:'ORIGINAL_AUTHORIZATION',body:await request.text()},{status:401});
 if(url.pathname==='/csa-assets-r3/catalogue-directory.mjs')return new Response(originalDirectoryScript,{headers:{'content-type':'application/javascript','etag':'original'}});
 if(url.pathname==='/games/csa_58069')return new Response('<head><script type="module" src="'+oldAsset+'"></script></head><body><form class="play" action="/games/csa_58069" method="post"><input name="mode" value="real"><button>Play · ETB</button></form></body>',{headers:{'content-type':'text/html'}});
 return new Response('original result');
}});
