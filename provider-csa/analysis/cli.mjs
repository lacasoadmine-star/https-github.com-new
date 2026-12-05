import{readFile}from'node:fs/promises';
import{binaryPayoffReview,analyzeOfficialRoundExports}from'./math-review.mjs';
const[mode='model',path]=process.argv.slice(2);
try{
 if(!['model','rounds'].includes(mode))throw Error('USE_MODEL_OR_ROUNDS');
 const input=path?JSON.parse(await readFile(path,'utf8')):undefined;
 if(mode==='rounds'&&!input)throw Error('OFFICIAL_ROUND_EXPORT_FILE_REQUIRED');
 const report=mode==='model'?binaryPayoffReview(input):analyzeOfficialRoundExports(input.exports|| (Array.isArray(input)?input:[input]));
 if(mode==='rounds'&&typeof input.paginationComplete==='boolean')report.inputPaginationComplete=input.paginationComplete;
 process.stdout.write(JSON.stringify(report,null,2)+'\n');
}catch(error){process.stderr.write(JSON.stringify({error:error.message?.match(/^[A-Z_]+$/)?.[0]||'ANALYSIS_INPUT_INVALID'})+'\n');process.exitCode=1;}
