import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker,{sha256} from '../src/worker.mjs';
import {database} from '../scripts/sqlite.mjs';
import {validate} from '../src/domain.mjs';
import {syncRecords} from '../public/sync.mjs';
async function fixture(t){
 const DB=database(),DB_SECOND=database();t.after(()=>{DB.close();DB_SECOND.close();});
 const firstPassword=randomBytes(32).toString('base64url'),secondPassword=randomBytes(32).toString('base64url');
 const env={DB,DB_SECOND,AUTH_USERNAME:'familia',AUTH_PASSWORD_SHA256:await sha256(firstPassword),AUTH_SECOND_USERNAME:'Polito',AUTH_SECOND_PASSWORD_SHA256:await sha256(secondPassword),ASSETS:{fetch:async()=>new Response('app')}};
 function client(){
  let cookie='',identity=null;
  async function call(path,method='GET',body,custom={}){
   const r=await worker.fetch(new Request('https://despensa.test'+path,{method,headers:{...(method==='GET'?{}:{Origin:'https://despensa.test','Content-Type':'application/json','X-Despensa':'1'}),...(cookie?{Cookie:cookie}:{}),...(identity&&path!=='/api/login'?{'X-Despensa-Account':identity}:{}),...custom},...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
   return {status:r.status,headers:r.headers,data:await r.json()};
  }
  async function login(username,password){const r=await call('/api/login','POST',{username,password});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0];identity=r.data.id;return r;}
  const state=async()=>{const r=await call('/api/state');assert.equal(r.status,200);return r.data;};
  async function create(kind,data){const r=await call('/api/'+kind,'POST',data);assert.equal(r.status,200,JSON.stringify(r.data));return (await state()).records.filter(r=>r.kind===kind).at(-1);}
  return {call,login,state,create};
 }
 return {env,firstPassword,secondPassword,client};
}
async function clients(t){const f=await fixture(t),first=f.client(),second=f.client();await first.login('familia',f.firstPassword);await second.login('Polito',f.secondPassword);return {...f,first,second};}
test('la migración vincula sesiones anteriores a la cuenta original sin reescribir inventario o historial',()=>{
 const db=new DatabaseSync(':memory:');try{
  for(const name of ['0001_initial.sql','0002_capacity.sql','0003_barcodes.sql'])db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
  db.prepare("INSERT INTO records(id,kind,data) VALUES('legacy','product',?)").run(JSON.stringify(validate('product',{name:'Arroz anterior'})));
  db.prepare("INSERT INTO sessions(token_hash,credential_version,expires_at) VALUES('old-token','old-version',9999999999)").run();
  const before=JSON.stringify({records:db.prepare('SELECT * FROM records').all(),history:db.prepare('SELECT * FROM history').all(),meta:db.prepare('SELECT * FROM inventory_meta').all()});
  db.exec(readFileSync(new URL('../migrations/0004_accounts.sql',import.meta.url),'utf8'));
  assert.equal(db.prepare('SELECT account_key FROM sessions').get().account_key,'primary');
  assert.equal(JSON.stringify({records:db.prepare('SELECT * FROM records').all(),history:db.prepare('SELECT * FROM history').all(),meta:db.prepare('SELECT * FROM inventory_meta').all()}),before);
 }finally{db.close();}
});
test('cada usuario entra con su propia contraseña y recibe únicamente su identidad',async t=>{
 const f=await clients(t);
 assert.deepEqual((await f.first.call('/api/session')).data,{id:'primary',username:'familia',pantry_name:'Nuestra casa'});
 assert.deepEqual((await f.second.call('/api/session')).data,{id:'second',username:'Polito',pantry_name:'Despensa de Polito'});
 const bad=f.client();assert.equal((await bad.call('/api/login','POST',{username:'Polito',password:f.firstPassword})).status,401);
 assert.equal((await bad.call('/api/login','POST',{username:'familia',password:f.secondPassword})).status,401);
 const lower=f.client();assert.equal((await lower.login('polito',f.secondPassword)).data.username,'Polito');
});
test('datos e historial nuevos quedan en bases independientes y la segunda comienza vacía',async t=>{
 const f=await clients(t);const a=await f.first.create('product',{name:'Producto familiar privado'});
 assert.equal((await f.second.state()).records.length,0);assert.equal((await f.second.state()).history.length,0);
 const b=await f.second.create('product',{name:'Producto de la segunda casa'});
 assert.deepEqual((await f.first.state()).records.map(r=>r.id),[a.id]);assert.deepEqual((await f.second.state()).records.map(r=>r.id),[b.id]);
 assert.equal(f.env.DB._raw.prepare('SELECT active_count FROM inventory_meta').get().active_count,1);
 assert.equal(f.env.DB_SECOND._raw.prepare('SELECT active_count FROM inventory_meta').get().active_count,1);
});
test('no permite editar, eliminar, mover, recibir ni deshacer registros de otra despensa',async t=>{
 const f=await clients(t),p=await f.first.create('product',{name:'Privado'}),l=await f.first.create('location',{name:'Lugar privado'});
 const lot=await f.first.create('lot',{product_id:p.id,location_id:l.id,quantity:5}),shopping=await f.first.create('shopping',{name:'Compra privada',product_id:p.id});
 const before=JSON.stringify(await f.first.state()),event=(await f.first.state()).history[0];
 for(const method of ['PUT','DELETE'])assert.equal((await f.second.call('/api/product/'+p.id,method,{version:p.version,data:{name:'Intento'}})).status,404);
 assert.equal((await f.second.call('/api/move','POST',{id:lot.id,version:lot.version,amount:1,location_id:null})).status,404);
 assert.equal((await f.second.call('/api/receive','POST',{shopping_id:shopping.id,version:shopping.version,lot:{product_id:p.id,quantity:1}})).status,404);
 assert.equal((await f.second.call('/api/undo/'+event.id,'POST',{})).status,409);
 const after=await f.first.state(),original=JSON.parse(before);assert.deepEqual(after.records,original.records);assert.deepEqual(after.history,original.history);
});
test('las referencias cruzadas de productos y lugares son rechazadas por la base propia',async t=>{
 const f=await clients(t),p=await f.first.create('product',{name:'Producto A'}),l=await f.first.create('location',{name:'Lugar A'}),own=await f.second.create('product',{name:'Producto B'});
 assert.equal((await f.second.call('/api/lot','POST',{product_id:p.id,quantity:1})).status,409);
 assert.equal((await f.second.call('/api/lot','POST',{product_id:own.id,location_id:l.id,quantity:1})).status,409);
 assert.equal((await f.second.call('/api/shopping','POST',{name:'No válido',product_id:p.id})).status,409);
 assert.equal((await f.second.state()).records.length,1);assert.equal((await f.first.state()).records.length,2);
});
test('ignora selectores de despensa del cliente y rechaza respuestas para otra cuenta esperada',async t=>{
 const f=await clients(t);const own=await f.second.create('product',{name:'Solo B'});
 const r=await f.second.call('/api/state?account=primary&pantry=main&db=DB');assert.equal(r.status,200);assert.deepEqual(r.data.records.map(r=>r.id),[own.id]);
 assert.equal((await f.second.call('/api/state','GET',undefined,{'X-Despensa-Account':'primary'})).status,401);
 assert.equal((await f.first.call('/api/state','GET',undefined,{'X-Despensa-Account':'second'})).status,401);
});
test('el cierre de todas las sesiones y la rotación de una cuenta no afectan a la otra',async t=>{
 const f=await clients(t),secondOther=f.client();await secondOther.login('Polito',f.secondPassword);
 assert.equal((await f.first.call('/api/logout-all','POST',{})).status,200);assert.equal((await f.first.call('/api/state')).status,401);
 assert.equal((await f.second.call('/api/state')).status,200);assert.equal((await secondOther.call('/api/state')).status,200);
 await f.first.login('familia',f.firstPassword);f.env.AUTH_SECOND_PASSWORD_SHA256=await sha256(randomBytes(32).toString('base64url'));
 assert.equal((await f.second.call('/api/state')).status,401);assert.equal((await f.first.call('/api/state')).status,200);
});
test('exportación, paginación y sincronización incremental están limitadas a cada base',async t=>{
 const f=await clients(t);
 for(const [db,prefix] of [[f.env.DB,'A'],[f.env.DB_SECOND,'B']]){const stmt=db._raw.prepare("INSERT INTO records(id,kind,data) VALUES(?,'product',?)");for(let i=0;i<520;i++)stmt.run(prefix+i,JSON.stringify(validate('product',{name:prefix+' producto '+i})));}
 for(const [client,prefix] of [[f.first,'A'],[f.second,'B']]){
  const data=await syncRecords(async path=>(await client.call(path)).data);assert.equal(data.map.size,520);assert.ok([...data.map.keys()].every(id=>id.startsWith(prefix)));
  const exp=await client.call('/api/export');assert.equal(exp.data.total_active,520);assert.ok(exp.data.records.every(r=>r.id.startsWith(prefix)));
  assert.equal(JSON.stringify(exp.data).includes(f.firstPassword),false);assert.equal(JSON.stringify(exp.data).includes(f.secondPassword),false);
 }
 await f.first.call('/api/product/A0','PUT',{version:1,data:{name:'Cambio A'}});
 assert.equal((await f.second.call('/api/state?since=0')).data.records.length,0);
});
test('un mismo código puede estar en ambas despensas y la búsqueda no revela productos privados ajenos',async t=>{
 const f=await clients(t),code='03017620422003';
 await f.first.create('product',{name:'Nombre privado A',barcode:code});
 f.env.DB_SECOND._raw.prepare('INSERT INTO barcode_cache(barcode,payload,expires_at) VALUES(?,?,?)').run(code,JSON.stringify({status:'not_found',barcode:code}),Math.floor(Date.now()/1000)+3600);
 const absent=await f.second.call('/api/barcode/lookup','POST',{barcode:code});assert.equal(absent.data.status,'not_found');assert.equal(JSON.stringify(absent.data).includes('privado'),false);
 await f.second.create('product',{name:'Nombre privado B',barcode:code});
 assert.equal((await f.first.call('/api/barcode/lookup','POST',{barcode:code})).data.product.name,'Nombre privado A');
 assert.equal((await f.second.call('/api/barcode/lookup','POST',{barcode:code})).data.product.name,'Nombre privado B');
});
test('falla de forma cerrada si ambas cuentas apuntan al mismo objeto de base y no habilita cambios de contraseña',async t=>{
 const f=await clients(t);assert.equal((await f.first.call('/api/account/password','POST',{})).status,404);
 assert.equal((await f.first.call('/api/accounts','POST',{})).status,404);
 f.env.DB_SECOND=f.env.DB;assert.equal((await f.second.call('/api/state')).status,503);
});

test('una pestaña antigua sin identidad explícita no recibe inventario de la segunda cuenta',async t=>{const f=await clients(t);assert.equal((await f.second.call('/api/state','GET',undefined,{'X-Despensa-Account':''})).status,401);assert.equal((await f.first.call('/api/state','GET',undefined,{'X-Despensa-Account':''})).status,200);});
