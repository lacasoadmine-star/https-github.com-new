// The current rebuild is serial. Reserving other titles here would not build
// them, and would make this target's admission policy harder to review.
export const PROTECTED_MACHINE_IDS=Object.freeze([
  'multi_hot_5_video','multi_hot_5_native','hot_foxy_20','foxy_hot_20_native',
  'habeshafortune5_native','habesha_fortune_5_native','ssg72_habesha_fortune_5_v1'
]);
export const MACHINES=Object.freeze([Object.freeze({
  order:1,name:'Multi Hot 40',machineId:'ssg72_multi_hot_40_v1',
  route:'/games/ssg72_multi_hot_40_v1',completed:false,deployed:false
})]);
export function findMachine(id){return MACHINES.find(machine=>machine.machineId===id)??null;}
export function requireMachine(id){const machine=findMachine(id);if(!machine)throw Error('SSG72_UNKNOWN_MACHINE');return machine;}
