import {DurableObject} from 'cloudflare:workers';
import {RequestGuardCoordinator,gameTraffic,normalizeIp} from './gate.mjs';
export class RequestSecurity extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.guard=new RequestGuardCoordinator(ctx,env);}
 async #keepAlive(){
  if(!this.guard)this.guard=new RequestGuardCoordinator(this.ctx,this.env);
  const now=Date.now(),scheduled=await this.ctx.storage.getAlarm();
  if(scheduled===null||scheduled<now+23*3600000)await this.ctx.storage.setAlarm(now+24*3600000);
 }
 async check(input){await this.#keepAlive();return this.guard.check(input);}
 async gameRate({path,method}){
  if(!gameTraffic(path,method))return{status:503,error:'NETWORK_CHECK_UNAVAILABLE'};
  await this.#keepAlive();return this.guard.consume(path,method)||{status:204};
 }
 async checkReputation({ip,path,method}){
  if(!gameTraffic(path,method)||!normalizeIp(ip)||normalizeIp(ip)!==ip)return{status:503,error:'NETWORK_CHECK_UNAVAILABLE'};
  await this.#keepAlive();return this.guard.reputation(ip,path,method);
 }
 async reservePlayerProbe(){if(!this.guard)this.guard=new RequestGuardCoordinator(this.ctx,this.env);return this.guard.reservePlayerProbe();}
 async alarm(){await this.ctx.storage.deleteAll();this.guard=null;}
}
