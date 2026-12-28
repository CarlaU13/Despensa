import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
test('crear la segunda cuenta es idempotente y rotar la primera conserva el segundo acceso',t=>{
 const dir=mkdtempSync(path.join(tmpdir(),'despensa-setup-test-'));
 t.after(()=>{assert.equal(path.dirname(path.resolve(dir)),path.resolve(tmpdir()));assert.ok(path.basename(dir).startsWith('despensa-setup-test-'));rmSync(dir,{recursive:true});});
 writeFileSync(path.join(dir,'.dev.vars'),'AUTH_USERNAME="familia"\nAUTH_PASSWORD_SHA256="'+'a'.repeat(64)+'"\n');
 function run(script,args=[]){const r=spawnSync(process.execPath,[new URL('../scripts/'+script,import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'),...args],{cwd:dir,encoding:'utf8'});assert.equal(r.status,0,r.stderr);}
 function vars(){return Object.fromEntries(readFileSync(path.join(dir,'.dev.vars'),'utf8').trim().split('\n').map(line=>{const i=line.indexOf('=');return [line.slice(0,i),JSON.parse(line.slice(i+1))];}));}
 run('setup-second.mjs',['Polito']);const first=vars(),access=readFileSync(path.join(dir,'.local/ACCESO-SEGUNDA-DESPENSA.txt'),'utf8');
 assert.equal(first.AUTH_PASSWORD_SHA256,'a'.repeat(64));assert.equal(first.AUTH_SECOND_USERNAME,'Polito');assert.match(first.AUTH_SECOND_PASSWORD_SHA256,/^[a-f0-9]{64}$/);
 run('setup-second.mjs',['Polito']);assert.deepEqual(vars(),first);assert.equal(readFileSync(path.join(dir,'.local/ACCESO-SEGUNDA-DESPENSA.txt'),'utf8'),access);
 run('setup.mjs',['--rotate']);const rotated=vars();assert.notEqual(rotated.AUTH_PASSWORD_SHA256,first.AUTH_PASSWORD_SHA256);assert.equal(rotated.AUTH_SECOND_PASSWORD_SHA256,first.AUTH_SECOND_PASSWORD_SHA256);assert.equal(rotated.AUTH_SECOND_USERNAME,'Polito');
});
