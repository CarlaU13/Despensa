import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {setup} from './setup.mjs';
const wrangler='node_modules/wrangler/bin/wrangler.js';
if(!existsSync(wrangler))throw Error('Instalá Wrangler primero: npm ci');
function run(args,options={}){const result=spawnSync(process.execPath,[wrangler,...args],{encoding:'utf8',...options});if(result.status!==0){if(result.stdout)process.stderr.write(result.stdout);if(result.stderr)process.stderr.write(result.stderr);throw Error('Falló una operación de Cloudflare.');}return result.stdout;}
setup();
const secrets={};for(const line of readFileSync('.dev.vars','utf8').split('\n').filter(Boolean)){const i=line.indexOf('=');secrets[line.slice(0,i)]=JSON.parse(line.slice(i+1));}
if(!secrets.AUTH_USERNAME||!/^[a-f0-9]{64}$/.test(secrets.AUTH_PASSWORD_SHA256||'')||!secrets.AUTH_SECOND_USERNAME||!/^[a-f0-9]{64}$/.test(secrets.AUTH_SECOND_PASSWORD_SHA256||''))throw Error('Prepará los accesos antes de publicar.');
if(secrets.AUTH_USERNAME.toLowerCase()===secrets.AUTH_SECOND_USERNAME.toLowerCase())throw Error('Los usuarios deben ser diferentes.');
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
const list=JSON.parse(run(['d1','list','--json']));
const original=config.d1_databases.find(d=>d.binding==='DB');
if(!list.some(d=>d.uuid===original.database_id))throw Error('La base original no está disponible en la cuenta autorizada. No se modificó ninguna base.');
for(const binding of config.d1_databases){
 if(binding.database_id.startsWith('00000000')){
  const found=list.find(d=>d.name===binding.database_name);let id=found?.uuid;
  if(!id){const output=run(['d1','create',binding.database_name]);id=output.match(/database_id["\s:=]+([a-f0-9-]{36})/i)?.[1];}
  if(!id)throw Error('No se pudo configurar la base adicional.');binding.database_id=id;
 }
}
if(new Set(config.d1_databases.map(d=>d.database_id)).size!==config.d1_databases.length)throw Error('Cada despensa debe tener una base diferente.');
writeFileSync('wrangler.jsonc',JSON.stringify(config,null,2)+'\n');
for(const binding of config.d1_databases)run(['d1','migrations','apply',binding.binding,'--remote'],{stdio:'inherit'});
// Send secret values via stdin only; never put them in terminal arguments.
run(['secret','bulk'],{input:JSON.stringify(secrets)});
run(['deploy'],{stdio:'inherit'});
console.log('Desplegado. Cada usuario accede a su propia despensa en la misma URL.');
