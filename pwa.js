// PWA: registra o service worker e mostra o botão discreto de instalação.
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    });
  }

  var standalone = window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
  if (standalone) return;

  var lang = (document.documentElement.lang || 'pt').slice(0, 2);
  var TEXT = {
    pt: { install: 'Instalar aplicativo', ios: 'Para instalar: toque em Compartilhar e depois em \u201cAdicionar \u00e0 Tela de In\u00edcio\u201d.', close: 'Fechar' },
    en: { install: 'Install app', ios: 'To install: tap Share, then \u201cAdd to Home Screen\u201d.', close: 'Close' },
    es: { install: 'Instalar aplicaci\u00f3n', ios: 'Para instalar: toca Compartir y luego \u201cA\u00f1adir a pantalla de inicio\u201d.', close: 'Cerrar' }
  };
  var t = TEXT[lang] || TEXT.pt;
  var KEY = 'pwa-ios-dismissed-wluizimoveis';

  function makeBox() {
    var box = document.createElement('div');
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', t.install);
    box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:999;max-width:min(320px,calc(100vw - 24px));'
      + 'background:#202b38;color:#ffffff;border:1px solid #3a3f4b;border-radius:12px;'
      + 'box-shadow:0 6px 24px rgba(0,0,0,.25);padding:10px 12px;font:14px/1.4 system-ui,-apple-system,sans-serif;'
      + 'display:flex;align-items:center;gap:10px';
    return box;
  }
  function closeBtn(box, remember) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = '\u00d7';
    b.setAttribute('aria-label', t.close);
    b.style.cssText = 'background:none;border:0;color:inherit;font-size:20px;line-height:1;cursor:pointer;padding:2px 4px;flex:none';
    b.addEventListener('click', function () {
      box.remove();
      if (remember) { try { localStorage.setItem(KEY, '1'); } catch (e) {} }
    });
    return b;
  }

  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    if (document.getElementById('pwa-install')) return;
    var box = makeBox();
    box.id = 'pwa-install';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = t.install;
    btn.style.cssText = 'background:#25d366;color:#0b1a10;border:0;border-radius:999px;'
      + 'padding:8px 16px;font:600 14px system-ui,-apple-system,sans-serif;cursor:pointer';
    btn.addEventListener('click', function () {
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.then(function () { deferred = null; box.remove(); });
    });
    box.appendChild(btn);
    box.appendChild(closeBtn(box, false));
    document.body.appendChild(box);
  });
  window.addEventListener('appinstalled', function () {
    var box = document.getElementById('pwa-install');
    if (box) box.remove();
  });

  // iPhone/iPad Safari: sem beforeinstallprompt -> instrução discreta, fechável.
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  var dismissed = false;
  try { dismissed = localStorage.getItem(KEY) === '1'; } catch (e) {}
  if (isIOS && isSafari && !dismissed) {
    var show = function () {
      if (document.getElementById('pwa-install')) return;
      var box = makeBox();
      box.id = 'pwa-install';
      var msg = document.createElement('span');
      msg.textContent = t.ios;
      box.appendChild(msg);
      box.appendChild(closeBtn(box, true));
      document.body.appendChild(box);
    };
    if (document.body) show();
    else document.addEventListener('DOMContentLoaded', show);
  }
})();
