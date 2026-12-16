import mongoose from 'mongoose';
import {Usuario,Sessao,Auditoria} from '../models.js';
import {cpf,str,hashPassword} from '../rules.js';
const uri=process.env.MONGO_URI;
if(!uri||!process.env.ADMIN_CPF||!process.env.ADMIN_NOME||!process.env.ADMIN_SENHA){console.error('Defina MONGO_URI, ADMIN_CPF, ADMIN_NOME e ADMIN_SENHA (senha temporária de no mínimo 12 caracteres).');process.exit(1);}
try{
 const n=cpf(process.env.ADMIN_CPF),nome=str(process.env.ADMIN_NOME,'Nome'),senha=await hashPassword(process.env.ADMIN_SENHA);
 await mongoose.connect(uri);
 const all=await Usuario.find();const matches=all.filter(u=>String(u.cpf).replace(/\D/g,'')===n);
 if(matches.length>1)throw Error('CPF duplicado. Resolva manualmente antes de continuar.');
 let u=matches[0];
 if(u)await Usuario.updateOne({_id:u._id},{$set:{nome,cpf_normalizado:n,perfil:'ADMINISTRADOR',ativo:true,senha,mustChange:true}});
 else u=await Usuario.create({nome,cpf:n,cpf_normalizado:n,perfil:'ADMINISTRADOR',ativo:true,senha,mustChange:true});
 // Remove credenciais legadas não protegidas. Usuários são preservados, porém exigem redefinição.
 const legacy=await Usuario.updateMany({_id:{$ne:u._id},senha:{$exists:true,$not:/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/}},{$unset:{senha:1},$set:{mustChange:true}});
 await Sessao.deleteMany({});
 await Auditoria.create({operacao:'PREPARACAO_ACESSO',usuario_id:u._id,usuario:nome,detalhes:'Administrador habilitado; credenciais legadas removidas: '+legacy.modifiedCount});
 console.log('Administrador preparado. Usuários legados aguardando redefinição:',legacy.modifiedCount);
}catch(e){console.error('Falha na preparação:',e.message);process.exitCode=1;}finally{await mongoose.disconnect();}
