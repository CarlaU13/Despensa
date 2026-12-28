import {AppError} from './domain.mjs';
const enc=new TextEncoder();
export async function sha256(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let result=0;for(let i=0;i<a.length;i++)result|=a.charCodeAt(i)^b.charCodeAt(i);return result===0;}
export function token(){return [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');}
// Only high-entropy generated credentials are supported; no chosen-password flow.
export function accounts(env){
 if(!env.DB||!env.AUTH_USERNAME||!/^[a-f0-9]{64}$/.test(env.AUTH_PASSWORD_SHA256||''))throw new AppError(503,'La despensa todavía no está configurada.');
 const list=[{id:'primary',username:env.AUTH_USERNAME,password_hash:env.AUTH_PASSWORD_SHA256,DB:env.DB,pantry_name:'Nuestra casa'}];
 if(env.AUTH_SECOND_USERNAME&&/^[a-f0-9]{64}$/.test(env.AUTH_SECOND_PASSWORD_SHA256||'')&&env.DB_SECOND){
  if(env.AUTH_SECOND_USERNAME.toLowerCase()===env.AUTH_USERNAME.toLowerCase()||env.DB_SECOND===env.DB)throw new AppError(503,'Las cuentas deben tener accesos y bases diferentes.');
  list.push({id:'second',username:env.AUTH_SECOND_USERNAME,password_hash:env.AUTH_SECOND_PASSWORD_SHA256,DB:env.DB_SECOND,pantry_name:'Despensa de '+env.AUTH_SECOND_USERNAME});
 }
 return list;
}
export function publicAccount(account){return {id:account.id,username:account.username,pantry_name:account.pantry_name};}
export async function credentialVersion(account){return sha256(account.username+':'+account.password_hash);}
export async function sessionFor(request,env,name){
 const match=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'=')),raw=match?.slice(match.indexOf('=')+1);
 if(!raw||!/^[a-f0-9]{64}$/.test(raw))return null;
 const hash=await sha256(raw);
 const row=await env.DB.prepare('SELECT * FROM sessions WHERE token_hash=? AND expires_at>?').bind(hash,Math.floor(Date.now()/1000)).first();
 if(!row)return null;
 const account=accounts(env).find(a=>a.id===row.account_key);
 return account&&equal(row.credential_version,await credentialVersion(account))?{hash,account}:null;
}
