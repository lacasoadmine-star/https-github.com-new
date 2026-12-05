import{readFile,writeFile}from'node:fs/promises';
import{exportOfficialRounds}from'./provider-round-export.mjs';
// Configuration has playerId/from/to/maxPages; credentials are environment only.
const[configuration,out]=process.argv.slice(2);
try{
 if(!configuration||!out)throw Error('CONFIG_AND_PRIVATE_OUTPUT_PATH_REQUIRED');
 const input=JSON.parse(await readFile(configuration,'utf8'));
 const result=await exportOfficialRounds(input);
 await writeFile(out,JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({saved:true,returnedRows:result.returnedRows,paginationComplete:result.paginationComplete,productionMutations:0}));
}catch(error){console.error(JSON.stringify({error:error.code||error.message?.match(/^[A-Z_]+$/)?.[0]||'HISTORY_EXPORT_FAILED'}));process.exitCode=1;}
