import {DurableObject} from 'cloudflare:workers';
import {WithdrawalCodeCoordinator} from './durable-bridge.mjs';
export class WithdrawalCodes extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.coordinator=new WithdrawalCodeCoordinator(ctx,env);}
 coordinate(input){return this.coordinator.coordinate(input);}
}
