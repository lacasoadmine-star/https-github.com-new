// The public renderer registers two aliases for the same M40 clips. Its older
// audio loader can decode one media instance twice concurrently; modern Chrome
// rejects assigning a second non-null buffer to that AudioBufferSourceNode.
// Coalesce those decode callbacks per instance without replacing any sound.
(()=>{
 const prototype=PIXI.sound.webaudio.WebAudioMedia.prototype,decode=prototype._decode,pending=new WeakMap();
 prototype._decode=function(source,callback){
  const cached=pending.get(this);
  if(cached){
   if(cached.complete){callback?.(null,this.parent);return;}
   if(callback)cached.callbacks.push(callback);return;
  }
  const record={callbacks:callback?[callback]:[],complete:false};pending.set(this,record);
  try{return decode.call(this,source,(error,parent,instance)=>{
   if(error)pending.delete(this);else record.complete=true;
   for(const notify of record.callbacks.splice(0))notify(error,parent,instance);
  });}catch(error){pending.delete(this);throw error;}
 };
})();
