/* Run manually with TEST_MONGO_URI pointing to a disposable NEW test database. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
const uri=process.env.TEST_MONGO_URI;
if(!uri)throw Error('Defina TEST_MONGO_URI para banco isolado de testes.');
await mongoose.connect(uri);
const db=mongoose.connection.db;
assert.match(db.databaseName,/teste|test/i,'Use somente um banco dedicado a testes.');
assert.equal((await db.listCollections().toArray()).length,0,'Banco de teste deve estar vazio.');
await mongoose.disconnect();
const cpf='12345678900',senha='TesteLocal#2026!',nova='SomenteTeste#2026!';
const env={...process.env,MONGO_URI:uri,NODE_ENV:'development',PORT:'18081',APP_ORIGIN:'http://localhost:18081',ADMIN_CPF:cpf,ADMIN_NOME:'Administrador Teste',ADMIN_SENHA:senha};
const bootstrap=spawn(process.execPath,['scripts/admin.mjs'],{env,stdio:'inherit'});
assert.equal((await once(bootstrap,'exit'))[0],0);
const server=spawn(process.execPath,['server.js'],{env,stdio:'inherit'});
const origin='http://localhost:18081';
let cookie='';
async function call(path,body,status=200,opts={}){
 const response=await fetch(origin+path,{headers:{...(body!==undefined?{'Content-Type':'application/json','Origin':origin}:{}),...(cookie?{Cookie:cookie}:{}),...opts.headers},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});
 assert.equal(response.status,status,path+': '+(await response.clone().text()).slice(0,500));
 const set=response.headers.get('set-cookie');if(set)cookie=set.split(';')[0];
 return response.json();
}
const post=(path,body,status=200)=>call(path,{...body,chave:randomUUID()},status);
try{
 for(let i=0;i<100;i++){try{if((await fetch(origin+'/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,150));}
 await call('/api/estoque',undefined,401);
 await call('/api/login',{cpf,senha},403,{headers:{Origin:'https://invalid.example'}});
 await call('/api/login',{cpf,senha},200);
 await call('/api/estoque',undefined,403);
 await call('/api/senha',{atual:senha,nova});
 await call('/api/login',{cpf,senha:nova});
 await post('/api/produtos',{nome_produto:'Arroz Teste',categoria_item:'Insumo Alimentar',metrica_base:'KG',estoque_minimo:10});
 let data=await call('/api/estoque');const produto_id=data.produtos[0]._id;
 const e={produto_id,quantidade:100,tipo_documento:'NOTA FISCAL',numero_documento:'NF-TESTE',numero_lote:'L-1',data_validade:'2099-01-01',chave:randomUUID()};
 await call('/api/entradas',e);assert.equal((await call('/api/entradas',e)).repetido,true);
 await post('/api/entradas',e,409);
 await post('/api/entradas',{...e,numero_documento:'NF-VENCIDA',data_validade:'2000-01-01'},400);
 data=await call('/api/estoque');const lote_id=data.lotes[0]._id;assert.equal(data.lotes.length,1);assert.equal(data.produtos[0].saldo,100);
 const out={lote_id,tipo:'SAIDA',quantidade:20,detalhes:'Consumo de teste',chave:randomUUID()};
 await call('/api/movimentos',out);assert.equal((await call('/api/movimentos',out)).repetido,true);
 await post('/api/movimentos',{lote_id,tipo:'PERDA',quantidade:5,detalhes:'Avaria de teste'});
 await post('/api/movimentos',{lote_id,tipo:'SAIDA',quantidade:76,detalhes:'Saldo insuficiente'},409);
 await post('/api/movimentos',{lote_id,tipo:'INVENTARIO',quantidade:74,saldo_esperado:75,detalhes:'Conferência de teste'});
 data=await call('/api/estoque');assert.equal(data.produtos[0].saldo,74);
 const h=await call('/api/historico');assert.equal(h.saidas.length,1);assert.equal(h.perdas.length,1);assert.equal(h.auditoria.filter(x=>x.operacao==='INVENTARIO').length,1);
 const users=await call('/api/usuarios');assert(!('senha' in users[0]));
 await post('/api/usuarios',{nome:'Operador Teste',cpf:'98765432100',senha:'OperadorTeste#123',perfil:'OPERADOR'});
 const backup=await fetch(origin+'/api/backup',{headers:{Cookie:cookie}});assert.equal(backup.status,200);const content=await backup.json();assert.equal(content.versao,'1.0.1');assert(!JSON.stringify(content).includes(nova));
 await call('/api/logout',{});await call('/api/estoque',undefined,401);
 await call('/api/login',{cpf:'98765432100',senha:'OperadorTeste#123'});
 await call('/api/senha',{atual:'OperadorTeste#123',nova:'NovaOperadorTeste#123'});await call('/api/login',{cpf:'98765432100',senha:'NovaOperadorTeste#123'});
 await call('/api/usuarios',undefined,403);await post('/api/movimentos',{lote_id,tipo:'INVENTARIO',quantidade:80,detalhes:'Bloqueado'},403);
 console.log('INTEGRAÇÃO APROVADA: autenticação, papéis, CSRF, duplicidade, estoque, vencimento, perda, inventário, auditoria, backup e logout.');
}finally{server.kill();await once(server,'exit');}
