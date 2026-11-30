// A cross-game guard is not proof that an earlier request never settled.
// Keep its original journal; never turn this code into automatic refund/retry.
export function activeRoundConflict(error,gameId){
 if(error?.status!==409||typeof error.code!=='string')return null;
 const match=/^FINISH_ACTIVE_ROUND:([a-z][a-z0-9_]{0,95})$/.exec(error.code);
 if(!match||match[0]!==error.code||match[1]===gameId)return null;
 return Object.freeze({gameId:match[1]});
}
