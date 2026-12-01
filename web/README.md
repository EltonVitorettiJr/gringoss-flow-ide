# Gringoss — versão 11

Execute `npm install` na raiz, depois `cd web` e `npm run dev`. Requer Node.js 22.13+ com SQLite integrado.

Acesso público: `/`. Administrador: `/admin`, usuário `admin`. A senha de demonstração combinada é inicializada automaticamente se `web/data/admin.json` não existir. A senha existente é preservada. Não é necessário executar `setup:admin` a cada inicialização.

**Antes de publicar:** não use a senha padrão. Defina `GRINGOSS_ADMIN_PASSWORD` no ambiente do servidor antes da primeira inicialização (mínimo 12 caracteres) ou, com o servidor desligado, remova apenas `web/data/admin.json` e execute `npm run setup:admin` dentro de `web`. Invalide sessões antigas antes de disponibilizar publicamente. Use HTTPS e um servidor de produção adequado.

Preserve a pasta `web/data` entre versões para manter os agendamentos e a senha. Não publique essa pasta nem arquivos de configuração privados.

Os cartões públicos usam ilustrações SVG locais e não dependem de imagens externas.
