## Versão 8 — agenda e página do cliente (modo local)

- `/agenda`: agenda administrativa, consulta e cancelamento.
- `/agendar`: página independente, lista de serviços ativos, horários livres, nome e telefone.
- Os exemplos fictícios foram removidos da agenda real. A chave local de agendamentos é nova para não misturar dados antigos de simulação.
- O modo local armazena os registros no navegador e sincroniza abas da mesma origem. Não é um sistema multiusuário publicado: ainda necessita de autenticação administrativa, API pública segura, banco de dados compartilhado e validação transacional no servidor. O formulário público fica indisponível quando a API é habilitada para evitar confirmação falsa. Não use dados reais em ambiente compartilhado.
- Horários são ofertados em intervalos de 15 minutos, respeitando duração, intervalo de preparação, antecedência mínima, feriados e exceções de domingo. Não há limite de navegação futura no modo local.

## Versão 9 — agenda compartilhada e acesso administrativo

Esta versão usa um backend local integrado ao Vite e SQLite (`web/data/gringoss.sqlite`), com senha do administrador armazenada como hash scrypt em `web/data/admin.json`. A pasta `api/` (Fastify/Prisma) foi preservada como implementação anterior, mas não é utilizada por este fluxo. Requer Node.js 22.13 ou mais recente (testado com 22.16.0; SQLite pode emitir aviso experimental).

No PowerShell, a partir da raiz extraída:

```powershell
npm install
cd web
npm run setup:admin
npm run dev
```

Escolha uma senha com pelo menos 12 caracteres, confirme-a (não será exibida na tela) e entre em `/admin` com o usuário `admin`. A página `/` é a página pública do cliente. `/agenda`, `/horarios` e `/servicos` são protegidos; a API também exige sessão administrativa para ler dados pessoais ou alterar configurações. A página pública não retorna nomes ou telefones de outros clientes. Os agendamentos são confirmados no servidor dentro de uma transação SQLite, verificando horários, duração, intervalos, datas bloqueadas, antecedência e limite por telefone/dia. O navegador consulta o servidor a cada 5 segundos. O limite inicial de agendamento é de 60 dias e pode ser alterado em Serviços.

O banco começa vazio de atendimentos, com os serviços e regras padrão. Não há importação automática dos registros do navegador da versão 8. Preserve a pasta `web/data` em atualizações e faça backups com o servidor parado. Não publique essa pasta nem compartilhe o arquivo de credenciais.

A versão destina-se a testes locais. Não exponha o Vite à internet. Para publicar, configure um servidor de produção HTTPS, armazenamento persistente, backups, proteção contra abuso e monitoramento; a cookie deve ser Secure (variável GRINGOSS_HTTPS=1 quando aplicável atrás de um proxy HTTPS). O código antigo da pasta `api` não é iniciado junto com esta versão. A troca de senha exige parar o servidor, remover `web/data/admin.json`, invalidar as sessões na tabela `sessions` e executar novamente a configuração. Não há recuperação de senha por e-mail. Não envie dados reais antes de revisar a infraestrutura e as medidas de privacidade.

### Lembretes automáticos (v27)

O servidor verifica a agenda a cada 15 segundos e cria um lembrete único por atendimento na última hora antes do início (horário de Brasília). Atendimentos cancelados não geram novos lembretes. Se o servidor reiniciar dentro dessa janela, o lembrete será criado caso ainda não exista. As notificações são internas ao site, sem SMS ou WhatsApp.

## Versão 31 — armazenamento permanente

O banco, as notificações, os clientes e as credenciais ficam em `%LOCALAPPDATA%\GringossBarbearia\data` no Windows (ou `~/GringossBarbearia/data` em outros sistemas). A variável `GRINGOSS_DATA_DIR` pode definir outro caminho permanente. As próximas versões devem manter esse caminho. Não distribua dados de clientes no ZIP.

Antes de iniciar esta versão pela primeira vez, pare todos os servidores antigos. Se houver dados anteriores, a partir da pasta web da versão 31 execute `npm run migrate:data -- "C:\Users\gabri\Downloads\gringoss-flow-ide-visual-v30\web\data"` (ajuste o caminho para a versão que contém os dados desejados). A migração faz uma cópia consistente do SQLite, preserva os IDs e credenciais, não altera a origem e não sobrescreve um banco existente. Não combina bancos de várias versões. Depois execute `npm run dev`. Para novos projetos sem dados anteriores, basta iniciar o servidor. Faça backups periódicos com o servidor parado. O acesso por telefone continua vinculado ao navegador cadastrado; não é autenticação por SMS.
