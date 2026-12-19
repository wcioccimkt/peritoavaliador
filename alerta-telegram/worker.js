// Alerta no Telegram e por e-mail para a página wluizimoveis.com.br
// Worker: alerta-wluizimoveis (Cloudflare, plano gratuito)
//
// Como funciona:
// - A página envia POST /alerta com { tipo: "formulario" | "whatsapp", ... }
// - Este Worker avisa nos DOIS canais: Telegram (Bot API) e e-mail
//   (Resend, para contato@wluizimoveis.com.br).
//
// Configuração (uma única vez, pelo painel da Cloudflare):
// - Segredo TELEGRAM_BOT_TOKEN: token do robô do BotFather (colado pelo dono).
// - Segredo RESEND_API_KEY: chave de envio do Resend (colada pelo dono;
//   pode ser uma chave nova, só para este alerta, sem mexer na do Mailflare).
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

// --- Canal e-mail (Resend) -------------------------------------------------

const EMAIL_DESTINO = "contato@wluizimoveis.com.br";
const EMAIL_REMETENTE = "Alerta do site <alerta@wluizimoveis.com.br>";

function montarEmail(dados) {
  if (dados.tipo === "whatsapp") {
    const botao = limpar(dados.botao, 80);
    const texto =
      "Alguém clicou num botão de WhatsApp do site wluizimoveis.com.br.\n" +
      (botao ? `Botão: ${botao}\n` : "") +
      "Se a pessoa mandar a mensagem, ela aparece no seu WhatsApp.";
    return {
      assunto: "Clique no WhatsApp — site wluizimoveis.com.br",
      texto,
      html:
        "<p>💬 <b>Clique no WhatsApp</b> — site wluizimoveis.com.br</p>" +
        (botao ? `<p>Botão: ${escaparHtml(botao)}</p>` : "") +
        "<p>Se a pessoa mandar a mensagem, ela aparece no seu WhatsApp.</p>",
    };
  }
  const nome = limpar(dados.nome, 120);
  const telefone = limpar(dados.telefone, 40);
  const email = limpar(dados.email, 120);
  const mensagem = limpar(dados.mensagem, 1000);
  const linhas = ["Novo contato pelo formulário do site wluizimoveis.com.br", ""];
  if (nome) linhas.push(`Nome: ${nome}`);
  if (telefone) linhas.push(`WhatsApp: ${telefone}`);
  if (email) linhas.push(`E-mail: ${email}`);
  if (mensagem) linhas.push(`Mensagem: ${mensagem}`);
  const htmlLinhas = ["<p>🔔 <b>Novo contato pelo formulário</b> — site wluizimoveis.com.br</p>"];
  if (nome) htmlLinhas.push(`<p>Nome: ${escaparHtml(nome)}</p>`);
  if (telefone) htmlLinhas.push(`<p>WhatsApp: ${escaparHtml(telefone)}</p>`);
  if (email) htmlLinhas.push(`<p>E-mail: ${escaparHtml(email)}</p>`);
  if (mensagem) htmlLinhas.push(`<p>Mensagem: ${escaparHtml(mensagem)}</p>`);
  return {
    assunto: `Novo contato pelo site${nome ? `: ${nome}` : ""} — wluizimoveis.com.br`,
    texto: linhas.join("\n"),
    html: htmlLinhas.join("\n"),
    responderPara: email || undefined,
  };
}

async function enviarEmail(env, dados) {
  if (!env.RESEND_API_KEY) return "nao_configurado";
  const email = montarEmail(dados);
  const corpo = {
    from: EMAIL_REMETENTE,
    to: [EMAIL_DESTINO],
    subject: email.assunto,
    text: email.texto,
    html: email.html,
  };
  if (email.responderPara) corpo.reply_to = email.responderPara;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(corpo),
    });
    return r.ok ? "enviado" : "falhou";
  } catch {
    return "falhou";
  }
}

async function enviarTelegram(env, dados) {
  if (!env.TELEGRAM_BOT_TOKEN) return "nao_configurado";
  const chatId =
    limpar(env.TELEGRAM_CHAT_ID, 32) || (await descobrirChatId(env));
  if (!chatId) return "chat_nao_descoberto";
  const envio = await telegram(env, "sendMessage", {
    chat_id: chatId,
    text: montarMensagem(dados),
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
  return envio.ok ? "enviado" : "falhou";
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
          telegram_token_configurado: Boolean(env.TELEGRAM_BOT_TOKEN),
          telegram_chat_configurado: Boolean(limpar(env.TELEGRAM_CHAT_ID, 32) || chatGuardado),
          email_configurado: Boolean(env.RESEND_API_KEY),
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

    // Avisa nos dois canais; basta um funcionar para o alerta valer.
    const [telegramResultado, emailResultado] = await Promise.all([
      enviarTelegram(env, dados),
      enviarEmail(env, dados),
    ]);
    const algumEnviou =
      telegramResultado === "enviado" || emailResultado === "enviado";
    return respostaJson(
      {
        ok: algumEnviou,
        telegram: telegramResultado,
        email: emailResultado,
      },
      algumEnviou ? 200 : 503,
      origem,
    );
  },
};
