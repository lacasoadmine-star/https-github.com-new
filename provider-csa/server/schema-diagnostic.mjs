import {createHmac,timingSafeEqual} from 'node:crypto';
export const SCHEMA_PATH='/api/csa/diagnostic/schema';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const message=timestamp=>'superwin-csa-schema-v1\n'+timestamp+'\nGET\n'+SCHEMA_PATH;
export function schemaProof(secret,timestamp){return createHmac('sha256',secret).update(message(timestamp)).digest('hex');}
export async function readCanonicalSchema(pool){
 const client=await pool.connect();
 try{
  await client.query("SET statement_timeout='2000ms'");
  const columns=await client.query("SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='sw_rebuild' AND table_name='users' ORDER BY ordinal_position");
  const nested=await client.query("SELECT DISTINCT p.key AS container,c.field FROM sw_rebuild.users u CROSS JOIN LATERAL jsonb_each(to_jsonb(u)) p CROSS JOIN LATERAL jsonb_object_keys(CASE WHEN jsonb_typeof(p.value)='object' THEN p.value ELSE '{}'::jsonb END) c(field) WHERE c.field IN ('email','phone','country','username','first_name','last_name') ORDER BY 1,2 LIMIT 40");
  return{columns:columns.rows.map(r=>({name:r.column_name,type:r.data_type})),nestedContactFields:nested.rows.map(r=>({container:r.container,field:r.field}))};
 }finally{client.release();}
}
export function createSchemaDiagnostic({createPool,env=process.env,now=Date.now}){
 return async request=>{
  const url=new URL(request.url);if(url.pathname!==SCHEMA_PATH)return null;
  const ts=request.headers.get('x-csa-diagnostic-time')||'',proof=request.headers.get('x-csa-diagnostic-signature')||'';
  if(request.method!=='GET'||url.search||!env.CSA_SECRET||!/^\d{10,12}$/.test(ts)||Math.abs(now()/1000-Number(ts))>60||!/^[a-f0-9]{64}$/.test(proof))return json({error:'NOT_FOUND'},404);
  const expected=schemaProof(env.CSA_SECRET,ts);if(!timingSafeEqual(Buffer.from(expected),Buffer.from(proof)))return json({error:'NOT_FOUND'},404);
  let pool;try{pool=createPool();return json(await readCanonicalSchema(pool));}catch{return json({error:'DIAGNOSTIC_UNAVAILABLE'},503);}finally{if(pool)await pool.end().catch(()=>{});}
 };
}
