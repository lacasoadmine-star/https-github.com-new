import os,socket,subprocess,time,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent
TOOLS=Path(os.environ.get('SUPERWIN_QA_TOOLS','/workspace/scratch/f5d94358cef7/qa-tools'))
PG=TOOLS/'node_modules/@embedded-postgres/linux-x64/native'
DATA=Path(os.environ.get('SUPERWIN_QA_DATA','/workspace/scratch/f5d94358cef7/qa-db'))
env={**os.environ,'LD_LIBRARY_PATH':str(PG/'lib'),'CSA_LOCAL_FINANCE_FIXTURES':'1','CSA_QA_DATABASE_URL':'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa','SUPERWIN_CHROMIUM_EXECUTABLE':os.environ.get('SUPERWIN_CHROMIUM_EXECUTABLE','/tmp/chromium'),'SUPERWIN_CORE_SCREENSHOT_DIR':str(ROOT/'evidence'),'AGENT_JSDOM':str(ROOT.parent/'agent-workspace/qa/node_modules/jsdom/lib/api.js')}
log=open(ROOT/'qa-postgres.log','w')
pg=subprocess.Popen([str(PG/'bin/postgres'),'-D',str(DATA),'-p','55432','-h','127.0.0.1','-c',"unix_socket_directories="] ,env=env,stdout=log,stderr=log)
try:
 for _ in range(100):
  if pg.poll() is not None:raise RuntimeError('Local PostgreSQL failed; see qa-postgres.log')
  try:
   with socket.create_connection(('127.0.0.1',55432),timeout=.2):break
  except OSError:time.sleep(.1)
 else:raise RuntimeError('Local PostgreSQL did not become ready')
 subprocess.run(['node','--input-type=module','-e',"import pg from './node_modules/pg/lib/index.js';const c=new pg.Client({connectionString:'postgres://postgres@127.0.0.1:55432/postgres'});await c.connect();if(!(await c.query(\"select 1 from pg_database where datname='csa_qa'\")).rowCount)await c.query('CREATE DATABASE csa_qa');await c.end();"],cwd=ROOT.parent/'server',env=env,check=True)
 subprocess.run(['node','--test',str(ROOT/'management.test.mjs'),str(ROOT/'boundary.test.mjs'),str(ROOT/'ui.test.mjs'),str(ROOT.parent/'core-owner-spin-20261210/owner-accounts.test.mjs'),str(ROOT.parent/'core-owner-spin-20261210/wallet-repeat.test.mjs'),str(ROOT.parent/'server/owner-funding.test.mjs')],env=env,check=True)
 subprocess.run([sys.executable,str(ROOT/'browser-qa.py')],env=env,check=True)
finally:
 pg.terminate()
 try:pg.wait(timeout=8)
 except subprocess.TimeoutExpired:pg.kill();pg.wait()
 log.close()
