import express from 'express';
import mongoose from 'mongoose';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Usuario,Produto,Entrada,Saida,Quebra,Destino,Auditoria,Sessao } from './models.js';
import { AppError,requireThat,str,cpf,number,dateValue,today,expired,movementBalance,normalize,digest,hashPassword,verifyPassword,csvCell,round } from './rules.js';
const app=express();const PORT=process.env.PORT||8000;
const env=process.env.NODE_ENV||'development';const secure=env==='production';
app.disable('x-powered-by');
if(secure) app.set('trust proxy',1);
app.use((req,res,next)=>{
 res.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});
 if(req.path.startsWith('/api/'))res.set('Cache-Control','no-store');
 if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.path.startsWith('/api/')){
  if(!req.is('application/json'))return res.status(415).json({erro:'Utilize JSON.'});
  const origin=req.get('origin');const allowed=process.env.APP_ORIGIN||req.protocol+'://'+req.get('host');
  if(origin!==allowed)return res.status(403).json({erro:'Origem não autorizada.'});
 }
 next();
});
app.use(express.json({limit:'64kb'}));
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const cookie={httpOnly:true,secure,sameSite:'strict',path:'/',maxAge:8*60*60*1000};
function token(req){return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('cp_session='))?.slice(11)||'';}
function actor(req){return {usuario_id:req.user._id,usuario:req.user.nome};}
const viewUser=u=>({_id:u._id,nome:u.nome,perfil:u.perfil,ativo:u.ativo,mustChange:u.mustChange});
const loginLimits=new Map();
setInterval(()=>{for(const [k,v] of loginLimits)if(v.until<Date.now())loginLimits.delete(k);},60000).unref();
app.get('/health',(req,res)=>res.status(mongoose.connection.readyState===1?200:503).json({version:'1.0.1',database:mongoose.connection.readyState===1?'ok':'indisponível'}));
app.post('/api/login',wrap(async(req,res)=>{
 const n=cpf(req.body.cpf);const keys=['ip:'+req.ip,'cpf:'+n];
 for(const k of keys){let v=loginLimits.get(k);if(!v||v.until<Date.now())v={count:0,until:Date.now()+15*60*1000};requireThat(v.count<(k.startsWith('ip:')?30:6),'Muitas tentativas. Aguarde 15 minutos.',429);v.count++;loginLimits.set(k,v);}
 const formatted=n.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/,'$1.$2.$3-$4');
 const users=await Usuario.find({$or:[{cpf_normalizado:n},{cpf:n},{cpf:formatted}]}).select('+senha').limit(2);
 const u=users.length===1?users[0]:null;
 requireThat(u&&u.ativo!==false&&await verifyPassword(req.body.senha,u.senha),'CPF ou senha inválidos. Usuários antigos precisam de redefinição.',401);
 const old=token(req);if(old)await Sessao.deleteOne({token:digest(old)});
 const t=randomBytes(32).toString('hex');await Sessao.create({token:digest(t),usuario_id:u._id,vence:new Date(Date.now()+cookie.maxAge)});
 await Auditoria.create({operacao:'LOGIN',usuario_id:u._id,usuario:u.nome,detalhes:'Acesso autenticado'});loginLimits.delete('cpf:'+n);res.cookie('cp_session',t,cookie).json(viewUser(u));
}));
app.use('/api',wrap(async(req,res,next)=>{
 const t=token(req);requireThat(/^[a-f0-9]{64}$/.test(t),'Entre no sistema.',401);
 const session=await Sessao.findOne({token:digest(t),vence:{$gt:new Date()}});
 requireThat(session,'Sessão encerrada.',401);
 const u=await Usuario.findById(session.usuario_id);requireThat(u&&u.ativo!==false,'Acesso bloqueado.',401);
 req.user=u;
 if(u.mustChange&&!['/me','/senha','/logout'].includes(req.path))throw new AppError(403,'Altere sua senha temporária.');
 next();
}));
app.get('/api/me',(req,res)=>res.json(viewUser(req.user)));
app.post('/api/logout',wrap(async(req,res)=>{await Sessao.deleteOne({token:digest(token(req))});res.clearCookie('cp_session',{...cookie,maxAge:undefined}).json({ok:true});}));
app.post('/api/senha',wrap(async(req,res)=>{
 const u=await Usuario.findById(req.user._id).select('+senha');requireThat(await verifyPassword(req.body.atual,u.senha),'Senha atual incorreta.',403);
 const hash=await hashPassword(req.body.nova);await Usuario.updateOne({_id:u._id},{$set:{senha:hash,mustChange:false}});await Sessao.deleteMany({usuario_id:u._id});await Auditoria.create({operacao:'ALTERACAO_SENHA',usuario_id:u._id,usuario:u.nome,detalhes:'Senha pessoal alterada'});res.clearCookie('cp_session',{...cookie,maxAge:undefined}).json({ok:true});
}));
const gestor=(req,res,next)=>['ADMINISTRADOR','ADMINISTRATIVO'].includes(req.user.perfil)?next():next(new AppError(403,'Operação restrita à gestão.'));
const admin=(req,res,next)=>req.user.perfil==='ADMINISTRADOR'?next():next(new AppError(403,'Operação exclusiva do administrador.'));
function objectId(v){requireThat(typeof v==='string'&&/^[0-9a-f]{24}$/i.test(v),'Identificador inválido.');return v;}
const categories=['Insumo Alimentar','Material de Consumo','Utensílio/Bem Durável'];
const units=['KG','LITROS','UNIDADE','OUTRAS'];
function enumValue(v,values,name){requireThat(values.includes(v),name+' inválido.');return v;}
async function atomic(req,operacao,fn){
 const k=str(req.body.chave,'Identificador da operação',100);requireThat(/^[a-f0-9-]{36}$/i.test(k),'Identificador inválido.');
 const key=req.user._id+':'+k;
 const ordered=Object.fromEntries(Object.entries(req.body).filter(([name])=>!['chave','senha'].includes(name)).sort(([a],[b])=>a.localeCompare(b)));
 const fingerprint=digest(JSON.stringify({operacao,path:req.originalUrl,body:ordered}));
 const same=record=>record.operacao===operacao&&record.fingerprint===fingerprint;
 const existing=await Auditoria.findOne({chave:key});if(existing){requireThat(same(existing),'Identificador já utilizado.',409);return {ok:true,repetido:true};}
 try{return await mongoose.connection.transaction(async session=>{
  const again=await Auditoria.findOne({chave:key}).session(session);if(again){requireThat(same(again),'Identificador já utilizado.',409);return {ok:true,repetido:true};}
  const meta=await fn(session);await Auditoria.create([{...actor(req),...meta,operacao,chave:key,fingerprint}],{session});return {ok:true};
 });}catch(e){if(e.code===11000){const duplicate=await Auditoria.findOne({chave:key});if(duplicate&&same(duplicate))return {ok:true,repetido:true};throw new AppError(409,'Registro duplicado.');}throw e;}
}
app.get('/api/estoque',wrap(async(req,res)=>{
 const [produtos,lotes]=await Promise.all([Produto.find().sort({nome_produto:1}).lean(),Entrada.find().sort({data_validade:1,createdAt:1}).lean()]);
 const currentDate=today();const map=new Map();const categoriesById=new Map(produtos.map(p=>[String(p._id),p.categoria_item]));
 for(const l of lotes){const key=String(l.produto_id);const a=map.get(key)||{saldo:0,vencido:0,semValidade:0,minimo:0};const q=Number(l.quantidade_atual)||0;a.saldo=round(a.saldo+q);if(expired(l.data_validade))a.vencido=round(a.vencido+q);if(!l.data_validade&&categoriesById.get(key)==='Insumo Alimentar')a.semValidade=round(a.semValidade+q);a.minimo=Math.max(a.minimo,l.estoque_minimo||0);map.set(key,a);}
 const summary=produtos.map(p=>{const a=map.get(String(p._id))||{saldo:0,vencido:0,semValidade:0,minimo:0};const disp=round(a.saldo-a.vencido-a.semValidade),min=p.estoque_minimo??a.minimo;return {...p,...a,minimo:min,disponivel:disp,status:disp<=0?'Em falta':disp<min?'Estoque baixo':'Disponível'};});
 res.json({produtos:summary,lotes,referencia:new Date(),hoje:currentDate});
}));
app.post('/api/produtos',gestor,wrap(async(req,res)=>{
 const b=req.body;const nome=str(b.nome_produto,'Produto');const norm=normalize(nome);const categoria=enumValue(b.categoria_item,categories,'Categoria');const metrica=enumValue(b.metrica_base,units,'Unidade');const minimo=number(b.estoque_minimo,'Estoque mínimo',{zero:true});
 res.json(await atomic(req,'PRODUTO',async session=>{
  const existentes=await Produto.find().session(session);requireThat(!existentes.some(p=>normalize(p.nome_produto)===norm),'Produto já cadastrado.',409);
  const [p]=await Produto.create([{nome_produto:nome,nome_normalizado:norm,categoria_item:categoria,metrica_base:metrica,estoque_minimo:minimo}],{session});return {produto_id:p._id,detalhes:nome};
 }));
}));
app.post('/api/produtos/:id/minimo',gestor,wrap(async(req,res)=>{
 const id=objectId(req.params.id),minimo=number(req.body.estoque_minimo,'Estoque mínimo',{zero:true});
 res.json(await atomic(req,'ESTOQUE_MINIMO',async session=>{
 const p=await Produto.findById(id).session(session);requireThat(p,'Produto não localizado.',404);await Produto.updateOne({_id:id},{$set:{estoque_minimo:minimo}},{session});return {produto_id:p._id,detalhes:'Estoque mínimo: '+(p.estoque_minimo??'não definido')+' → '+minimo};
 }));
}));
app.post('/api/entradas',wrap(async(req,res)=>{
 const b=req.body;const pId=objectId(b.produto_id),q=number(b.quantidade,'Quantidade'),tipo=enumValue(b.tipo_documento,['NOTA FISCAL','DOAÇÃO','DOCUMENTO INTERNO','ENTRADA INDIVIDUAL'],'Documento');
 const doc=str(b.numero_documento,'Número do documento'),lote=str(b.numero_lote,'Lote');
 res.json(await atomic(req,'ENTRADA',async session=>{
  const p=await Produto.findById(pId).session(session);requireThat(p&&p.ativo!==false,'Produto indisponível.',404);
  const validade=dateValue(b.data_validade,p.categoria_item==='Insumo Alimentar');requireThat(!expired(validade),'Não é permitido receber lote vencido.');
  // Serializa recebimentos do mesmo produto antes de verificar duplicidade.
  await Produto.updateOne({_id:p._id},{$inc:{revisao_estoque:1}},{session,strict:false});
  const duplicate=await Entrada.findOne({produto_id:p._id,tipo_documento:tipo,numero_documento:doc,numero_lote:lote,quantidade_inicial:q,data_validade:validade}).session(session);
  requireThat(!duplicate,'Entrada idêntica já registrada. Confira o histórico; use documento distinto para outra entrega.',409);
  const [e]=await Entrada.create([{produto_id:p._id,nome_produto_snapshot:p.nome_produto,quantidade_inicial:q,quantidade_atual:q,tipo_documento:tipo,numero_documento:doc,numero_lote:lote,data_validade:validade,estoque_minimo:p.estoque_minimo??0,fornecedor:String(b.fornecedor||'').trim().slice(0,150),usuario_id:req.user._id,usuario_responsavel:req.user.nome}],{session});
  return {produto_id:p._id,lote_id:e._id,antes:0,depois:q,quantidade:q,detalhes:tipo+' '+doc};
 }));
}));
app.post('/api/movimentos',wrap(async(req,res)=>{
 const b=req.body;const tipo=enumValue(b.tipo,['SAIDA','PERDA','INVENTARIO'],'Tipo');if(tipo==='INVENTARIO')requireThat(['ADMINISTRADOR','ADMINISTRATIVO'].includes(req.user.perfil),'Inventário restrito à gestão.',403);
 const id=objectId(b.lote_id),q=number(b.quantidade,'Quantidade',{zero:tipo==='INVENTARIO'}),detalhes=str(b.detalhes,tipo==='SAIDA'?'Destino ou utilização':'Justificativa',400);
 res.json(await atomic(req,tipo,async session=>{
  const l=await Entrada.findById(id).session(session);requireThat(l,'Lote não encontrado.',404);
  if(tipo==='SAIDA'){const p=await Produto.findById(l.produto_id).session(session);requireThat(p,'Produto não localizado.',409);requireThat(!(p.categoria_item==='Insumo Alimentar'&&!l.data_validade),'Lote alimentar sem validade: regularize o cadastro.',409);requireThat(!expired(l.data_validade),'Lote vencido: registre a perda.',409);}
  const antes=l.quantidade_atual;
  if(tipo==='INVENTARIO')requireThat(number(b.saldo_esperado,'Saldo de referência',{zero:true})===antes,'Saldo mudou após a consulta. Atualize e faça nova conferência.',409);
  const depois=movementBalance(antes,q,tipo);
  const changed=await Entrada.updateOne({_id:l._id,quantidade_atual:antes},{$set:{quantidade_atual:depois}},{session});requireThat(changed.matchedCount===1,'Saldo alterado. Atualize e tente novamente.',409);
  const common={entrada_lote_id:l._id,nome_produto:l.nome_produto_snapshot,usuario_responsavel:req.user.nome,usuario_id:req.user._id};
  if(tipo==='SAIDA')await Saida.create([{...common,quantidade_retirada:q,tipo_saida:'ITEM A ITEM',local_envio_destino:detalhes,numero_lote_origem:l.numero_lote}],{session});
  if(tipo==='PERDA')await Quebra.create([{...common,numero_lote:l.numero_lote,quantidade_danificada:q,motivo_justificado:detalhes}],{session});
  return {produto_id:l.produto_id,lote_id:l._id,antes,depois,quantidade:tipo==='INVENTARIO'?round(depois-antes):q,detalhes};
 }));
}));
app.get('/api/historico',wrap(async(req,res)=>{
 const start=req.query.inicio?dateValue(req.query.inicio):null,end=req.query.fim?dateValue(req.query.fim):null;
 const filter={};if(start||end){filter.createdAt={};if(start)filter.createdAt.$gte=new Date(req.query.inicio+'T00:00:00-03:00');if(end)filter.createdAt.$lt=new Date(new Date(req.query.fim+'T00:00:00-03:00').getTime()+86400000);}
 const [entradas,saidas,perdas,auditoria]=await Promise.all([Entrada.find(filter).sort({createdAt:-1}).lean(),Saida.find(filter).sort({createdAt:-1}).lean(),Quebra.find(filter).sort({createdAt:-1}).lean(),Auditoria.find(filter).sort({createdAt:-1}).lean()]);
 res.json({entradas,saidas,perdas,auditoria});
}));
app.get('/api/usuarios',admin,wrap(async(req,res)=>res.json(await Usuario.find().select('nome cpf perfil ativo mustChange').sort({nome:1}).lean())));
app.post('/api/usuarios',admin,wrap(async(req,res)=>{
 const b=req.body,n=cpf(b.cpf),nome=str(b.nome,'Nome'),perfil=enumValue(b.perfil,['ADMINISTRADOR','ADMINISTRATIVO','OPERADOR'],'Perfil'),hash=await hashPassword(b.senha);
 res.json(await atomic(req,'USUARIO',async session=>{
  const all=await Usuario.find().session(session);requireThat(!all.some(u=>String(u.cpf).replace(/\D/g,'')===n),'CPF já cadastrado.',409);
  const [u]=await Usuario.create([{nome,cpf:n,cpf_normalizado:n,perfil,senha:hash,mustChange:true,ativo:true}],{session});return {detalhes:'Criação do usuário '+u._id};
 }));
}));
app.post('/api/usuarios/:id/redefinir',admin,wrap(async(req,res)=>{
 const id=objectId(req.params.id),hash=await hashPassword(req.body.senha);
 res.json(await atomic(req,'REDEFINICAO',async session=>{
  const u=await Usuario.findById(id).session(session);requireThat(u,'Usuário não localizado.',404);
  await Usuario.updateOne({_id:id},{$set:{senha:hash,mustChange:true}},{session});await Sessao.deleteMany({usuario_id:id},{session});return {detalhes:'Redefinição de senha do usuário '+id};
 }));
}));
app.post('/api/usuarios/:id/status',admin,wrap(async(req,res)=>{
 const id=objectId(req.params.id);requireThat(id!==String(req.user._id),'Não é permitido desativar o próprio usuário.');requireThat(typeof req.body.ativo==='boolean','Status inválido.');
 res.json(await atomic(req,'STATUS_USUARIO',async session=>{
 const u=await Usuario.findById(id).session(session);requireThat(u,'Usuário não localizado.',404);await Usuario.updateOne({_id:id},{$set:{ativo:req.body.ativo}},{session});await Sessao.deleteMany({usuario_id:id},{session});return {detalhes:(req.body.ativo?'Ativação ':'Desativação ')+id};
 }));
}));
app.get('/api/destinos',wrap(async(req,res)=>res.json(await Destino.find().sort({nome_local:1}).lean())));
app.get('/api/backup',admin,wrap(async(req,res)=>{
 const snapshot=await mongoose.connection.transaction(async session=>{
  const result={};for(const name of await mongoose.connection.db.listCollections().toArray()){if(name.type==='collection'&&name.name!=='sessoes_erp'&&!name.name.startsWith('system.'))result[name.name]=await mongoose.connection.db.collection(name.name).find({},{session}).toArray();}
  // Não exportar senhas antigas em texto puro; usuários legados continuam exigindo redefinição.
  if(result.usuarios)for(const u of result.usuarios)if(typeof u.senha==='string'&&!u.senha.startsWith('scrypt$'))delete u.senha;
  return result;
 },{readConcern:{level:'snapshot'}});
 res.attachment('cozinha-backup-'+today()+'.json').type('application/json').send(mongoose.mongo.BSON.EJSON.stringify({versao:'1.0.1',data:new Date(),colecoes:snapshot},{relaxed:false}));
}));
app.use('/api',(req,res)=>res.status(404).json({erro:'Operação não encontrada.'}));
for(const [file,section] of Object.entries({'dashboard.html':'estoque','entrada.html':'entradas','entradas.html':'entradas','saidas.html':'saidas','quebras.html':'perdas','relatorios.html':'relatorios','usuarios.html':'usuarios','cardapios.html':'estoque','pedidos.html':'estoque'}))app.get('/'+file,(req,res)=>res.redirect('/#'+section));
app.use(express.static(fileURLToPath(new URL('./public/',import.meta.url))));
app.use((err,req,res,next)=>{if(err instanceof AppError)return res.status(err.status).json({erro:err.message});if(err.type==='entity.parse.failed')return res.status(400).json({erro:'JSON inválido.'});if(err.code===11000)return res.status(409).json({erro:'Registro duplicado.'});console.error('Falha operacional:',err.name,err.code||'');res.status(500).json({erro:'Operação não confirmada. Atualize e verifique o histórico antes de repetir.'});});
if(!process.env.MONGO_URI){console.error('Defina MONGO_URI.');process.exit(1);}
try{
 await mongoose.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:10000});
 // Índices críticos e coleções pré-criadas antes de transações.
 await Promise.all([Usuario,Produto,Entrada,Saida,Quebra,Destino,Auditoria,Sessao].map(async m=>{try{await m.createCollection();}catch(e){if(e.code!==48)throw e;}await m.init();}));
 await Produto.collection.createIndex({nome_normalizado:1},{unique:true,sparse:true});
 await Usuario.collection.createIndex({cpf_normalizado:1},{unique:true,sparse:true});
 app.listen(PORT,()=>console.log('Cozinha Piloto ERP 1.0.1 — porta '+PORT));
}catch(e){console.error('Inicialização não concluída:',e.name,e.code||'');process.exit(1);}
