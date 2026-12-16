import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(scryptCb);
export class AppError extends Error { constructor(status,message){super(message);this.status=status;} }
export function requireThat(ok,message,status=400){if(!ok)throw new AppError(status,message);}
export function str(v,name,max=150){requireThat(typeof v==='string' && v.trim().length>0 && v.trim().length<=max, name+' inválido.');return v.trim();}
export function cpf(v){const n=String(v??'').replace(/\D/g,'');requireThat(n.length===11,'CPF deve ter 11 dígitos.');return n;}
export function number(v,name,{zero=false}={}){requireThat(typeof v==='number'||typeof v==='string'&&v.trim()!=='',name+' inválida.');const n=Number(v);requireThat(Number.isFinite(n)&&n<1e9&&(zero?n>=0:n>0)&&Math.abs(n*10000-Math.round(n*10000))<0.001,name+' inválida (até 4 casas decimais).');return n;}
export const round = n=>Math.round(n*10000)/10000;
export function dateValue(v,required=true){if(!v&&!required)return null;requireThat(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v),'Data inválida.');const d=new Date(v+'T00:00:00.000Z');requireThat(!isNaN(d)&&d.toISOString().slice(0,10)===v,'Data inválida.');return d;}
export function today(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function expired(validity,now=new Date()){return Boolean(validity)&&new Date(validity).toISOString().slice(0,10)<today(now);}
export function movementBalance(balance,q,kind){const available=number(balance,'Saldo',{zero:true}), amount=number(q,'Quantidade',{zero:kind==='INVENTARIO'});if(kind==='INVENTARIO')return amount;requireThat(['SAIDA','PERDA'].includes(kind),'Movimentação inválida.');requireThat(amount<=available,'Saldo insuficiente.',409);return round(available-amount);}
export function normalize(v){return v.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();}
export const digest=v=>createHash('sha256').update(v).digest('hex');
export function passwordPolicy(v){requireThat(typeof v==='string'&&v.length>=12&&v.length<=128,'Senha deve ter entre 12 e 128 caracteres.');}
export async function hashPassword(v){passwordPolicy(v);const salt=randomBytes(16).toString('hex');const key=await scrypt(v,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});return 'scrypt$'+salt+'$'+key.toString('hex');}
export async function verifyPassword(v,h){if(typeof v!=='string'||v.length>128||typeof h!=='string'||!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(h))return false;const [,salt,key]=h.split('$');const actual=await scrypt(v,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});return timingSafeEqual(actual,Buffer.from(key,'hex'));}
export function csvCell(value){let s=String(value??'');if(/^\s*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
