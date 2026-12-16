import fs from 'node:fs/promises';
import mongoose from 'mongoose';
const path=process.argv[2],uri=process.env.RESTORE_MONGO_URI;
if(!path||!uri||process.env.CONFIRMAR_RESTAURACAO!=='BANCO_VAZIO'){console.error('Uso: defina RESTORE_MONGO_URI (banco vazio separado) e CONFIRMAR_RESTAURACAO=BANCO_VAZIO; node scripts/restore.mjs backup.json');process.exit(1);}
try{
 const data=mongoose.mongo.BSON.EJSON.parse(await fs.readFile(path,'utf8'),{relaxed:false});
 if(data.versao!=='1.0.1'||!data.colecoes||typeof data.colecoes!=='object')throw Error('Formato de backup inválido.');
 await mongoose.connect(uri);
 const db=mongoose.connection.db;
 const collections=await db.listCollections().toArray();if(collections.length)throw Error('Destino não está vazio. Operação bloqueada antes de alterar dados.');
 for(const [name,docs] of Object.entries(data.colecoes)){if(!/^[a-zA-Z0-9_]+$/.test(name)||!Array.isArray(docs))throw Error('Coleção inválida no backup.');}
 for(const [name,docs] of Object.entries(data.colecoes)){await db.createCollection(name);if(docs.length)await db.collection(name).insertMany(docs);console.log(name,':',await db.collection(name).countDocuments());}
 console.log('Restaurado em banco separado. Valide os saldos e homologue antes de alterar o ambiente de produção.');
}catch(e){console.error('Restauração não concluída:',e.message);process.exitCode=1;}finally{await mongoose.disconnect();}
