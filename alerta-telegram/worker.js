// Alerta no Telegram para a página wluizimoveis.com.br
// Worker: alerta-wluizimoveis (Cloudflare, plano gratuito)
//
// Como funciona:
// - A página envia POST /alerta com { tipo: "formulario" | "whatsapp", ... }
// - Este Worker manda a mensagem para o Telegram do Washington via Bot API.
//
// Configuração (uma única vez, pelo painel da Cloudflare):
// - Segredo TELEGRAM_BOT_TOKEN: token do robô do BotFather (colado pelo dono).
// - Variável TELEGRAM_USERNAME: usuário do Telegram que recebe (sem @).
// - Variável TELEGRAM_CHAT_ID: opcional. Se vazia, o Worker descobre o chat
//   na primeira vez (o dono manda /start para o robô) e guarda no KV.
//   Se o robô já for usado com webhook em outra situação, a descoberta pode
//   não funcionar; nesse caso, preencha TELEGRAM_CHAT_ID com o número que o
//   robô @userinfobot informa.
//
// Proteção contra abuso: só aceita pedidos vindos do site, limita a
// quantidade por visitante e corta campos muito longos.

const ORIGENS_PERMITIDAS = [
  "https://wluizimoveis.com.br",
  "https://www.wluizimoveis.com.br",
];

const LIMITE_POR_IP = 5; // alertas
const JANELA_SEGUNDOS = 600; // em 10 minutos

function respostaJson(dados, status, origem) {
  const headers = { "content-type": "application/json; charset=utf-8" };
  if (origem && ORIGENS_PERMITIDAS.includes(origem)) {
    headers["access-control-allow-origin"] = origem;
  }
  return new Response(JSON.stringify(dados), { status, headers });
}

function limpar(texto, maximo) {
  return String(texto ?? "").trim().slice(0, maximo);
}

function escaparHtml(texto) {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function telegram(env, metodo, corpo) {
  const r = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${metodo}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo ?? {}),
    },
  );
  return r.json().catch(() => ({ ok: false }));
}

// Descobre o número do chat do dono a partir do @usuario.
// Só funciona se ele já tiver mandado uma mensagem (ex.: /start) para o robô
// e se o robô não estiver com webhook ativo em outro uso.
async function descobrirChatId(env) {
  const guardado = await env.ALERTA_KV.get("chat_id");
  if (guardado) return guardado;

  const usuario = limpar(env.TELEGRAM_USERNAME, 64).replace(/^@/, "").toLowerCase();
  if (!usuario) return null;

  const dados = await telegram(env, "getUpdates", { limit: 100 });
  if (!dados.ok || !Array.isArray(dados.result)) return null;

  for (const update of dados.result) {
    const mensagem = update.message || update.edited_message;
    const de = mensagem?.from;
    const chat = mensagem?.chat;
    if (!de || !chat) continue;
    if ((de.username || "").toLowerCase() === usuario) {
      const chatId = String(chat.id);
      await env.ALERTA_KV.put("chat_id", chatId);
      return chatId;
    }
  }
  return null;
}

async function limiteExcedido(env, ip) {
  if (!ip) return false;
  const chave = `rl:${ip}`;
  const agora = Math.floor(Date.now() / 1000);
  let registro = null;
  try {
    registro = JSON.parse((await env.ALERTA_KV.get(chave)) || "null");
  } catch {
    registro = null;
  }
  if (!registro || agora - registro.inicio >= JANELA_SEGUNDOS) {
    registro = { inicio: agora, total: 0 };
  }
  registro.total += 1;
  await env.ALERTA_KV.put(chave, JSON.stringify(registro), {
    expirationTtl: JANELA_SEGUNDOS,
  });
  return registro.total > LIMITE_POR_IP;
}

function montarMensagem(dados) {
  if (dados.tipo === "whatsapp") {
    const botao = limpar(dados.botao, 80);
    return (
      "💬 <b>Clique no WhatsApp</b> — site wluizimoveis.com.br\n" +
      (botao ? `Botão: ${escaparHtml(botao)}\n` : "") +
      "Alguém clicou para falar com você. Se a pessoa mandar a mensagem, ela aparece no seu WhatsApp."
    );
  }
  const nome = limpar(dados.nome, 120);
  const telefone = limpar(dados.telefone, 40);
  const email = limpar(dados.email, 120);
  const mensagem = limpar(dados.mensagem, 1000);
  const linhas = ["🔔 <b>Novo contato pelo formulário</b> — site wluizimoveis.com.br"];
  if (nome) linhas.push(`Nome: ${escaparHtml(nome)}`);
  if (telefone) linhas.push(`WhatsApp: ${escaparHtml(telefone)}`);
  if (email) linhas.push(`E-mail: ${escaparHtml(email)}`);
  if (mensagem) linhas.push(`Mensagem: ${escaparHtml(mensagem)}`);
  return linhas.join("\n");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origem = request.headers.get("origin");

    if (request.method === "GET" && url.pathname === "/") {
      const chatGuardado = await env.ALERTA_KV.get("chat_id").catch(() => null);
      return respostaJson(
        {
          ok: true,
          servico: "alerta-wluizimoveis",
          token_configurado: Boolean(env.TELEGRAM_BOT_TOKEN),
          chat_configurado: Boolean(limpar(env.TELEGRAM_CHAT_ID, 32) || chatGuardado),
        },
        200,
        origem,
      );
    }

    if (request.method === "OPTIONS") {
      if (origem && !ORIGENS_PERMITIDAS.includes(origem)) {
        return respostaJson({ ok: false, erro: "origem_nao_permitida" }, 403, origem);
      }
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": origem || ORIGENS_PERMITIDAS[0],
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "86400",
        },
      });
    }

    if (request.method !== "POST" || url.pathname !== "/alerta") {
      return respostaJson({ ok: false, erro: "nao_encontrado" }, 404, origem);
    }

    // Só aceita pedidos vindos da página (o navegador sempre manda Origin).
    if (!origem || !ORIGENS_PERMITIDAS.includes(origem)) {
      return respostaJson({ ok: false, erro: "origem_nao_permitida" }, 403, origem);
    }

    let dados;
    try {
      dados = JSON.parse(await request.text());
    } catch {
      return respostaJson({ ok: false, erro: "dados_invalidos" }, 400, origem);
    }

    if (!["formulario", "whatsapp"].includes(dados?.tipo)) {
      return respostaJson({ ok: false, erro: "tipo_invalido" }, 400, origem);
    }

    // Campo armadilha anti-robô do formulário: se veio marcado, ignora.
    if (dados.botcheck) {
      return respostaJson({ ok: true, ignorado: true }, 200, origem);
    }

    const ip = request.headers.get("cf-connecting-ip") || "";
    if (await limiteExcedido(env, ip)) {
      return respostaJson({ ok: false, erro: "muitos_alertas" }, 429, origem);
    }

    if (!env.TELEGRAM_BOT_TOKEN) {
      return respostaJson({ ok: false, erro: "token_nao_configurado" }, 503, origem);
    }

    const chatId =
      limpar(env.TELEGRAM_CHAT_ID, 32) || (await descobrirChatId(env));
    if (!chatId) {
      return respostaJson({ ok: false, erro: "chat_nao_descoberto" }, 503, origem);
    }

    const envio = await telegram(env, "sendMessage", {
      chat_id: chatId,
      text: montarMensagem(dados),
      parse_mode: "HTML",
      disable_web_page_preview: true,
    });

    if (!envio.ok) {
      return respostaJson({ ok: false, erro: "falha_no_telegram" }, 502, origem);
    }
    return respostaJson({ ok: true }, 200, origem);
  },
};
