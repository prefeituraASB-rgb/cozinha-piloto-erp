# Cozinha Piloto ERP — versão 1.0.1
Prefeitura de Águas de Santa Bárbara — SP | Controle formal de estoque

**Candidata à homologação.** Objetivo: substituir cadernos por registro eletrônico atualizado de entradas, consumo, distribuição, perdas, inventário e relatórios, conforme a descrição fornecida do apontamento C.8.2. Não constitui certificação de atendimento pelo Tribunal.

## Escopo simples
- Posição de estoque por produto e lote, saldos físicos, bloqueios, mínimos e alertas de vencimento.
- Cadastro de produtos e unidades, entrada por documento e lote, saída por utilização/destino, perdas justificadas.
- Inventário por lote com registro de saldo anterior e final.
- Histórico de entradas, saídas, perdas e auditoria; impressão A4/PDF pelo navegador; CSV compatível com Excel.
- Perfis administrador, administrativo e operador; conta individual; redefinição de senha, desativação sem exclusão.
- Backup manual JSON Extended e procedimento de recuperação em banco separado.
- Sem cadastro de alunos, refeições, planejamento nutricional, compras complexas ou custeio. As coleções legadas de cardápios, pedidos e destinos não são apagadas; cardápios e pedidos saem da interface, e o destino/utilização é informado na saída.

## Cuidado antes de atualizar
1. O ZIP original trazia credencial do Atlas em código. Revogue/troque o usuário ou a senha no Atlas antes de implantar e confira os acessos e eventos disponíveis. Não reutilize o segredo exposto.
2. Faça backup completo do banco antigo **antes** de qualquer execução de preparação. Use as ferramentas do Atlas ou `mongodump`, armazenando a cópia em local de acesso restrito. O backup antigo contém dados pessoais e pode conter senhas em texto puro.
3. Restaure a cópia para um banco de homologação diferente. Não teste sobre o estoque oficial. Esta versão mantém os nomes de coleção originais (usuarios, produtos, entradas, saidas, quebras, destinos). As coleções existentes de pedidos/cardápios são preservadas. Acrescenta auditorias e sessoes_erp. Não faz limpeza automática de estoques antigos.
4. Confira produtos, lotes, unidades e saldos através de inventário físico. A versão anterior podia registrar saída/perda sem baixar o saldo, portanto os dados anteriores não podem ser presumidos corretos. Corrija via inventário com justificativa; mantenha os históricos.
5. Todos os acessos legados exigem redefinição de senha. O comando `npm run admin` habilita o administrador indicado, remove senhas antigas inseguras de outros registros (sem deletar usuários), encerra sessões e registra a preparação. Faça isso somente após backup e com autorização. Depois, redefina as senhas dos usuários pelo painel.

## Instalação local / Render
Node 20 ou superior, MongoDB Atlas (replica set, obrigatório para transações).
1. Copie os arquivos desta versão para a raiz do repositório GitHub existente, substituindo os arquivos da aplicação. Mantenha cópia da versão anterior em branch/tag; remova os antigos HTML/JS da pasta public para evitar interfaces obsoletas. Não inclua node_modules, .env ou backups.
2. Execute `npm ci`. No Render, Build Command: `npm ci --omit=dev`. Start Command: `npm start`. Health Check Path: `/health`.
3. Configure as variáveis de ambiente do serviço: MONGO_URI (nova credencial e nome do banco correto), NODE_ENV=production e APP_ORIGIN=https://URL-EXATA-DO-SERVICO (sem barra ao final). Não coloque credenciais no GitHub. O serviço utiliza PORT fornecida pelo Render.
4. Inicialize o administrador uma vez com `npm run admin` em terminal autorizado com MONGO_URI, ADMIN_CPF, ADMIN_NOME e ADMIN_SENHA temporária de 12+ caracteres definidos como variáveis de ambiente. Em Windows PowerShell: defina com `$env:NOME_DA_VARIAVEL = "valor"`; não compartilhe valores. No Render, se não houver shell, configure temporariamente as variáveis e o Start Command `npm run admin && npm start`; depois do primeiro sucesso, volte obrigatoriamente para `npm start` e remova ADMIN_CPF, ADMIN_NOME e ADMIN_SENHA imediatamente. Evite reinicializações com o comando de preparação.
5. Entre com CPF e senha temporária. Altere a senha antes de utilizar. Redefina a senha de cada colaborador. Não há senha padrão.
6. Aprove `HOMOLOGACAO.md` usando banco de teste antes da produção. Depois do inventário inicial, emita a posição de estoque real e os relatórios para comprovação.

### Desenvolvimento local
Use MONGO_URI de teste e NODE_ENV=development, APP_ORIGIN=http://localhost:8000. Não rode admin ou aplicativos locais com credenciais de produção. `npm start` e abra http://localhost:8000. A aplicação não inicia se MONGO_URI não estiver configurada.

### Backup e recuperação
Em Usuários e backup, o administrador pode baixar um snapshot JSON Extended das coleções (sessões excluídas e senhas legadas em texto puro omitidas). Contém CPFs e hashes de senha: mantenha cópia protegida. Não use o arquivo como relatório público.
Para restaurar, use um **banco completamente vazio e separado**, configure RESTORE_MONGO_URI e CONFIRMAR_RESTAURACAO=BANCO_VAZIO e execute `npm run restore -- caminho-do-backup.json`. O script rejeita destinos que já possuem coleções; não apaga dados. Se a restauração falhar, considere o destino parcial e inicie novamente em outro banco vazio. Índices da aplicação são recriados na inicialização. Para o backup anterior à atualização, use ferramentas nativas do Atlas/MongoDB.
A rotina de cópia automática não foi implementada; defina periodicidade de backup conforme a política municipal, e teste a restauração antes de confiar nela.

### Regras operacionais
- Uma unidade de controle por produto (KG/LITROS/UNIDADE/OUTRAS); cadastre conforme a unidade física. Não há conversão automática de embalagens.
- Lote alimentar precisa de validade; lotes vencidos ou alimentos sem validade não podem sair para utilização. Perdas e inventário continuam disponíveis.
- Saídas e perdas não podem exceder saldo. Inventário é conferência física, exige justificativa e saldo de referência. Entradas idênticas (mesmo produto, documento, lote, validade e quantidade) são rejeitadas. Repetição da mesma operação com a mesma chave não duplica o registro; em erro de comunicação, consulte histórico antes de criar outra operação.
- A API exige autenticação e faz as movimentações e auditoria em transação. Usuários inativos não podem acessar. O cancelamento ocorre por ajuste de inventário justificado, não por exclusão de movimentos.
- Estoque disponível = saldo dos lotes menos saldo vencido e saldo alimentar sem validade. A indicação 'bloqueado' reúne ambos. Confira as inconsistências antigas (inclusive lotes sem produto) no inventário inicial.
- CSV usa separador ponto e vírgula e BOM UTF-8. O PDF vem do comando Imprimir/Salvar em PDF. Não é XLSX nativo.
- Autenticação por senha e sessão servidor; não possui 2FA nesta versão. Limite de tentativas por CPF/IP em memória do processo (reinício limpa contadores).

## Testes
`npm test`: testes unitários de validação e segurança.
`npm run test:integration`: configure TEST_MONGO_URI apontando para um banco **vazio e isolado** cujo nome contenha 'teste' ou 'test'. Cria dados fictícios nesse banco e exercita a API real. Nunca informe URI de produção. O banco de teste não é apagado ao terminar.
Resultados e limitações em `HOMOLOGACAO.md`. 
