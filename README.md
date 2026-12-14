# Presença GPS

Sistema web de lista de presença com validação de geolocalização, mapa de local do evento e exportação Excel.

## O que já está incluído
- Formulário público para nome completo e autorização de GPS.
- Seleção de eventos ativos.
- Validação de distância no banco de dados (padrão 1.000 m).
- Bloqueio de duplicidade por nome/evento.
- Painel administrativo com login Supabase.
- Mapa OpenStreetMap/Leaflet para marcar o local.
- Exportação `.xlsx` com data/hora, latitude, longitude, precisão e distância.
- SQL com tabelas, políticas RLS e função de registro.

## 1. Criar o Supabase
1. Crie um projeto no Supabase.
2. Abra SQL Editor e execute `supabase/schema.sql`.
3. Em Authentication > Users, crie o usuário administrador com e-mail e senha.
4. Copie o UUID do usuário criado.
5. Execute no SQL Editor, substituindo o e-mail:
   ```sql
   insert into public.admin_users(user_id)
   select id from auth.users where email = 'SEU_EMAIL_ADMIN';
   ```
6. Em Project Settings > API, copie Project URL e anon/publishable key.

## 2. Configurar o site
Abra `app.js` e substitua:
- `COLE_A_URL_DO_SUPABASE`
- `COLE_A_CHAVE_ANON_PUBLICA`

Use apenas a chave pública anon/publishable. Nunca exponha `service_role` ou secret key.

## 3. Publicar no GitHub Pages
1. Crie um repositório público chamado `presenca-gps`.
2. Envie `index.html`, `styles.css`, `app.js` e a pasta `supabase`.
3. Em Settings > Pages, escolha Deploy from a branch, branch `main`, pasta `/ (root)`.
4. Aguarde a publicação. O endereço será `https://SEU_USUARIO.github.io/presenca-gps/`.

O GPS do navegador exige HTTPS; o GitHub Pages fornece HTTPS.

## 4. Operação
- Entre em Área administrativa.
- Crie evento, data e raio (começa em 1.000 m).
- Clique no mapa para marcar o local.
- Salve o evento.
- Compartilhe o endereço do site e selecione o evento na tela pública.
- Em Participantes, selecione Ver presenças e depois Exportar Excel.

## Atenção: privacidade e segurança
- Informe claramente a finalidade da coleta e a política de retenção dos dados, conforme a LGPD.
- A localização do navegador pode ser imprecisa ou manipulada; GPS não é prova antifraude absoluta.
- O sistema rejeita precisão informada acima de 250 m e distâncias além do raio.
- O bloqueio de duplicidade por nome é básico: duas pessoas homônimas podem precisar de tratamento administrativo.
- Antes de uso oficial, valide políticas de acesso, aviso de privacidade, retenção e rotina de backup com o responsável institucional.
- Para maior robustez, considere autenticação individual, código de evento, limite de tentativas e auditoria.
