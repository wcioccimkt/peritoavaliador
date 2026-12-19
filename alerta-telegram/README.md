# Alerta no Telegram — wluizimoveis.com.br

Avisa no Telegram do Washington quando alguém envia o formulário de contato
ou clica num botão de WhatsApp da página wluizimoveis.com.br.

- Worker na Cloudflare: `alerta-wluizimoveis`
  (https://alerta-wluizimoveis.clarinsantista.workers.dev)
- Código: `worker.js` nesta pasta.
- A página chama `POST /alerta` ao enviar o formulário e ao clicar no WhatsApp.

## O que falta fazer uma única vez (dono do site)

1. Abrir o painel da Cloudflare e entrar em **Workers e Pages**.
2. Abrir o Worker **alerta-wluizimoveis**.
3. Ir em **Configurações → Variáveis e segredos**.
4. Clicar em **Adicionar**, escolher o tipo **Segredo**, nome
   `TELEGRAM_BOT_TOKEN`, e colar o token do robô (o que o BotFather deu).
   Salvar/implantar. O token não deve passar pelo chat.
5. No Telegram, abrir a conversa com o próprio robô e mandar `/start`.
   É assim que o Worker descobre para qual conversa mandar os alertas
   (ele procura o usuário @clarinsantista e guarda o número no KV).
6. Testar: enviar o formulário da página ou clicar num botão de WhatsApp.
   O alerta deve chegar no Telegram em segundos.

## Se o alerta não chegar

- Abrir https://alerta-wluizimoveis.clarinsantista.workers.dev/ no navegador:
  ele mostra se o token e o chat já estão configurados (sem mostrar valores).
- Se o robô já for usado com webhook em outra situação, a descoberta pelo
  `/start` pode não funcionar. Nesse caso: abrir o robô **@userinfobot** no
  Telegram, tocar em Iniciar, anotar o número (Id) que ele mostra e preencher
  a variável `TELEGRAM_CHAT_ID` do Worker com esse número
  (Configurações → Variáveis e segredos → Adicionar → tipo Texto).
  Esse número não é senha e pode ser informado no chat para configurarmos.

## Proteção contra abuso

Só aceita pedidos vindos de wluizimoveis.com.br, limita a 5 alertas por
visitante a cada 10 minutos, ignora o campo armadilha do formulário e corta
campos muito longos. Tudo no plano gratuito da Cloudflare.
