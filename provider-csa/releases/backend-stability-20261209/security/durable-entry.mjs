import {DurableObject} from 'cloudflare:workers';
import {RequestGuardCoordinator} from './gate.mjs';
export class RequestSecurity extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.guard=new RequestGuardCoordinator(ctx,env);}
 async check(input){
  if(!this.guard)this.guard=new RequestGuardCoordinator(this.ctx,this.env);
  const now=Date.now(),scheduled=await this.ctx.storage.getAlarm();
  if(scheduled===null||scheduled<now+23*3600000)await this.ctx.storage.setAlarm(now+24*3600000);
  return this.guard.check(input);
 }
 async reservePlayerProbe(){if(!this.guard)this.guard=new RequestGuardCoordinator(this.ctx,this.env);return this.guard.reservePlayerProbe();}
 async alarm(){await this.ctx.storage.deleteAll();this.guard=null;}
}
