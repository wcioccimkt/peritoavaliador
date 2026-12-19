# Alerta no Telegram e por e-mail — wluizimoveis.com.br

Avisa o Washington nos dois canais — Telegram e e-mail
(contato@wluizimoveis.com.br, via Resend) — quando alguém envia o formulário
de contato ou clica num botão de WhatsApp da página wluizimoveis.com.br.

- Worker na Cloudflare: `alerta-wluizimoveis`
  (https://alerta-wluizimoveis.clarinsantista.workers.dev)
- Código: `worker.js` nesta pasta.
- A página chama `POST /alerta` ao enviar o formulário e ao clicar no WhatsApp.

## O que falta fazer uma única vez (dono do site)

São dois segredos para colar no Worker. Nenhum deles deve passar pelo chat.

### 1. Token do robô do Telegram

1. Abrir o painel da Cloudflare e entrar em **Workers e Pages**.
2. Abrir o Worker **alerta-wluizimoveis**.
3. Ir em **Configurações → Variáveis e segredos**.
4. Clicar em **Adicionar**, escolher o tipo **Segredo**, nome
   `TELEGRAM_BOT_TOKEN`, e colar o token do robô (o que o BotFather deu).
   Salvar/implantar.
5. No Telegram, abrir a conversa com o próprio robô e mandar `/start`.
   É assim que o Worker descobre para qual conversa mandar os alertas
   (ele procura o usuário @clarinsantista e guarda o número no KV).

### 2. Chave do Resend (e-mail)

A chave que já está no Mailflare continua lá, sem mexer. Para o alerta,
cria-se uma chave nova, só dele:

1. Entrar em **resend.com** → **API Keys** → **Create API Key**.
2. Nome: `Alerta site`. Permissão: **Sending access**.
   Domínio: **wluizimoveis.com.br**. Criar e copiar a chave
   (ela aparece uma única vez).
3. Na Cloudflare, no Worker **alerta-wluizimoveis** →
   **Configurações → Variáveis e segredos** → **Adicionar** → tipo
   **Segredo**, nome `RESEND_API_KEY`, colar a chave. Salvar/implantar.

### 3. Testar

Enviar o formulário da página ou clicar num botão de WhatsApp.
O alerta deve chegar no Telegram e no e-mail contato@wluizimoveis.com.br
em segundos. No formulário, o e-mail de alerta vem com nome, WhatsApp e
e-mail da pessoa, e responder o e-mail responde direto para ela.

## Se o alerta não chegar

- Abrir https://alerta-wluizimoveis.clarinsantista.workers.dev/ no navegador:
  ele mostra se o token do Telegram, o chat e o e-mail já estão
  configurados (sem mostrar valores).
- Se o robô já for usado com webhook em outra situação, a descoberta pelo
  `/start` pode não funcionar. Nesse caso: abrir o robô **@userinfobot** no
  Telegram, tocar em Iniciar, anotar o número (Id) que ele mostra e preencher
  a variável `TELEGRAM_CHAT_ID` do Worker com esse número
  (Configurações → Variáveis e segredos → Adicionar → tipo Texto).
  Esse número não é senha e pode ser informado no chat para configurarmos.

## Proteção contra abuso

Só aceita pedidos vindos de wluizimoveis.com.br, limita a 5 alertas por
visitante a cada 10 minutos, ignora o campo armadilha do formulário e corta
campos muito longos. Tudo no plano gratuito da Cloudflare e do Resend.
