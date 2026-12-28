import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
export function setupSecond(username){
 if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{2,39}$/.test(username||''))throw Error('Indicá un nombre de usuario de 3 a 40 caracteres.');
 const vars={};for(const line of readFileSync('.dev.vars','utf8').split('\n').filter(Boolean)){const i=line.indexOf('=');vars[line.slice(0,i)]=JSON.parse(line.slice(i+1));}
 if(username.toLowerCase()===String(vars.AUTH_USERNAME).toLowerCase())throw Error('El segundo usuario debe ser diferente del primero.');
 if(vars.AUTH_SECOND_PASSWORD_SHA256){if(vars.AUTH_SECOND_USERNAME!==username)throw Error('Ya existe otra segunda cuenta configurada.');console.log('La segunda cuenta ya estaba preparada. No se cambió su contraseña.');return;}
 const password=randomBytes(32).toString('base64url');vars.AUTH_SECOND_USERNAME=username;vars.AUTH_SECOND_PASSWORD_SHA256=createHash('sha256').update(password).digest('hex');
 writeFileSync('.dev.vars',Object.entries(vars).map(([k,v])=>k+'='+JSON.stringify(v)).join('\n')+'\n',{mode:0o600});mkdirSync('.local',{recursive:true});
 writeFileSync('.local/ACCESO-SEGUNDA-DESPENSA.txt','ACCESO PRIVADO A LA SEGUNDA DESPENSA\n\nUsuario: '+username+'\nContraseña: '+password+'\n\nEsta cuenta tiene su propio inventario. Compartí el acceso solo con quienes usarán esta despensa.\n',{mode:0o600});
 console.log('Segunda cuenta preparada. Su acceso está en .local/ACCESO-SEGUNDA-DESPENSA.txt.');
}
if(process.argv[1]?.endsWith('setup-second.mjs'))setupSecond(process.argv[2]);
