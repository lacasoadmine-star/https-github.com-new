// Same visibility, filter, grouping, order and 500-row ceiling as the original
// report. Avoid rescanning a materialized matched set for every visible row.
export function boundedHistorySql(group,visibility,filters,relatedParameter,includeRelated){
 if(!includeRelated||filters==='true')return 'SELECT t.*,'+group+' group_id,false AS related FROM transfers t WHERE ('+visibility+') AND ('+filters+') AND '+(includeRelated?'':'NOT ')+relatedParameter+'::boolean ORDER BY t.created_at DESC,t.id DESC LIMIT 500';
 return 'WITH matched AS MATERIALIZED (SELECT t.id,'+group+' group_id FROM transfers t WHERE ('+visibility+') AND ('+filters+')) SELECT t.*,'+group+' group_id,(m.id IS NULL) related FROM transfers t LEFT JOIN matched m ON m.id=t.id WHERE ('+visibility+') AND (m.id IS NOT NULL OR ('+relatedParameter+'::boolean AND '+group+' IN (SELECT group_id FROM matched))) ORDER BY t.created_at DESC,t.id DESC LIMIT 500';
}
export const originalHistoryExpression='T="WITH visible AS (SELECT t.*,"+Sc+" group_id FROM transfers t WHERE "+n+"), matched AS (SELECT t.id,t.group_id FROM visible t WHERE "+y+") SELECT t.*,NOT EXISTS(SELECT 1 FROM matched m WHERE m.id=t.id) related FROM visible t WHERE EXISTS(SELECT 1 FROM matched m WHERE m.id=t.id OR ("+w+"::boolean AND m.group_id=t.group_id)) ORDER BY t.created_at DESC,t.id DESC LIMIT 500";return(await t.query(T,s)).rows';
export function repairHistoryRuntime(source){
 const start=source.indexOf('async function qt(t,e,r,i){'),end=source.indexOf('async function Mr(t,e,r,i){',start);
 if(start<0||end<0||source.indexOf(originalHistoryExpression)!==source.lastIndexOf(originalHistoryExpression)||!source.slice(start,end).includes(originalHistoryExpression)||source.includes('function swBoundedHistorySql('))throw Error('NATIVE_HISTORY_SOURCE_CHANGED');
 const helper=boundedHistorySql.toString().replace('boundedHistorySql(','swBoundedHistorySql(');
 const revised=source.slice(start,end).replace(originalHistoryExpression,'T=swBoundedHistorySql(Sc,n,y,w,p==="true");return await t.transaction(async db=>{await db.query("SET TRANSACTION READ ONLY");await db.query("SET LOCAL statement_timeout=\'2000ms\'");return(await db.query(T,s)).rows})');
 return source.slice(0,start)+helper+'\n'+revised+source.slice(end);
}
