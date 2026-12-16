# Checklist de homologação — C.8.2
Versão candidata 1.0.1. Objetivo restrito: sistema formal e atualizado de controle de estoque, substituindo cadernos. Não equivale a aprovação do Tribunal de Contas.

## Verificações realizadas no desenvolvimento
- [x] Sintaxe dos arquivos JavaScript.
- [x] Instalação das dependências com lockfile.
- [x] 16 testes unitários concluídos sem falhas: saldo, quantidade, saldo negativo, inventário, precisão, datas, validade, normalização, CPF, senha e CSV.
- [x] Simulação em DOM com API fictícia: nove telas carregadas e envio de uma saída; nenhum erro JavaScript capturado.
- [ ] Integração real com MongoDB: tentativa de iniciar instância MongoDB isolada impedida pelo ambiente de execução (open: Operation not permitted). Script de integração fornecido para homologação.
- [ ] Verificação visual em navegador real: executável de Chromium não disponível no ambiente local; interface responsiva por CSS, verificar desktop e celular.
- [ ] Conexão/implantação no Atlas e Render.
- [ ] Recuperação efetiva do backup em banco separado.
Nenhuma credencial de produção utilizada, nenhum dado oficial alterado.

## Checklist de aceite operacional
| Nº | Teste | Resultado aguardado |
|---|---|---|
| 01 | Login válido, inválido e bloqueado | Sessão segura e acesso negado a não autorizados |
| 02 | Login de operador em rotas restritas | Usuários/gestão de inventário bloqueados |
| 03 | Primeira senha e alteração | Senha temporária exige substituição |
| 04 | Cadastro de arroz em kg | Produto único no catálogo |
| 05 | Entrada de 100 kg em lote válido | Saldo 100 kg |
| 06 | Repetir a mesma entrada | Sem duplicação |
| 07 | Saída de 20 kg | Saldo 80 kg e registro associado |
| 08 | Perda de 5 kg | Saldo 75 kg e motivo registrado |
| 09 | Tentar saída de 76 kg | Operação bloqueada |
| 10 | Lote vencido/sem validade | Não permite saída alimentar |
| 11 | Conferir inventário físico 74 kg | Ajuste com saldo anterior 75 e final 74 |
| 12 | Conferência concorrente | Mudança de saldo bloqueia contagem desatualizada |
| 13 | Duas saídas concorrentes | Não gera saldo negativo |
| 14 | Histórico de usuário | Data, responsável, lote, justificativa e saldo |
| 15 | Painel atualizado | Saldo exibido corresponde aos registros |
| 16 | Relatórios por período | Filtros, CSV, impressão em A4 |
| 17 | Desativar usuário | Sessão revogada, histórico preservado |
| 18 | Backup manual | Arquivo JSON baixado pelo administrador |
| 19 | Restaurar backup isolado | Quantidades, produtos e históricos preservados |
| 20 | Validar registros antigos | Inventário físico inicial e divergências justificadas |

## Matriz de evidências a produzir após implantação
| Demanda | Evidência |
|---|---|
| Sistema formal | Identificação da versão, endereço do sistema e termo de implantação |
| Substituição dos cadernos | Prints dos registros eletrônicos reais e treinamento dos usuários |
| Estoque atualizado | Relatório de posição correspondente ao inventário e às movimentações reais |
| Rastreabilidade | Relatórios de entrada, saída, perda e ajustes, com data e responsável |
| Preservação dos registros | Backup e comprovação de restauração |
| Uso efetivo | Registros de operação e aceite assinado pela gestão da Cozinha Piloto |

Data, responsável, ambiente e resultado de cada teste devem ser registrados pelo município. Após aceitação, elaborar resposta ao C.8.2 anexando evidências reais; a conclusão definitiva depende da análise do Tribunal.
