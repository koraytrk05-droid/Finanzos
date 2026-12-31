/* Finanzos – läuft vor allem anderen: Farbschema setzen und beim Start helfen, falls eine Datei fehlt. */
(function () {
  try {
    var t = localStorage.getItem('finanzos-theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    var l = localStorage.getItem('finanzos-look');
    if (/^(anthrazit|blau|bordeaux)$/.test(l || '')) document.documentElement.dataset.look = l;
  } catch (e) { /* ohne gespeichertes Farbschema gilt die iPhone-Einstellung */ }

  var FILES = ['styles.css', 'app.js', 'util.js', 'data.js', 'db.js', 'store.js', 'engine.js', 'parser.js', 'assistant.js', 'charts.js', 'icons.js', 'views.js', 'forms.js', 'fx.js', 'hud.js', 'buy.js', 'coach.js', 'add.js', 'scan.js', 'ocr.js', 'remind.js', 'umzug.js', 'lock.js', 'lockui.js', 'options.js', 'sw.js', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
  var shown = false;

  function report(reason) {
    if (shown || window.finanzosReady) return;
    shown = true;
    Promise.all(FILES.map(function (f) {
      return fetch(f, { method: 'HEAD', cache: 'no-store' }).then(function (r) { return r.ok ? null : f; }, function () { return null; });
    })).then(function (l) {
      var missing = l.filter(Boolean), box = document.createElement('div'), h = document.createElement('h1'), p = document.createElement('p'), b = document.createElement('button');
      box.className = 'bootfail';
      box.style.cssText = 'position:fixed;inset:0;z-index:99;padding:20vh 28px;background:#16382B;color:#F5F0E4;font:17px/1.5 -apple-system,system-ui,sans-serif';
      h.style.fontSize = '24px';
      h.textContent = missing.length ? 'Es fehlen noch Dateien' : 'Finanzos konnte nicht starten';
      p.textContent = missing.length
        ? 'Lade diese Dateien in dein GitHub-Repository hoch, direkt neben index.html: ' + missing.join(', ') + '. Warte danach etwa zwei Minuten und lade neu.'
        : 'Deine Daten sind unverändert. Lade die App neu. Wenn das nicht hilft, schließe sie ganz und öffne sie noch einmal.' + (reason ? ' Technischer Grund: ' + reason : '');
      b.textContent = 'Neu laden';
      b.style.cssText = 'margin-top:20px;padding:14px 24px;border:0;border-radius:14px;background:#D9BD83;color:#24292B;font:600 17px -apple-system,system-ui,sans-serif';
      b.onclick = function () {
        /* Nur den Programmcode neu laden. Die Datenbank bleibt unangetastet. */
        var clear = window.caches && navigator.onLine ? caches.keys().then(function (k) { return Promise.all(k.map(function (x) { return caches.delete(x); })); }) : Promise.resolve();
        clear.then(function () { location.reload(); }, function () { location.reload(); });
      };
      box.append(h, p, b);
      document.body.append(box);
    });
  }
  window.finanzosFail = report;
  window.addEventListener('error', function (e) {
    if (e.target && (e.target.tagName === 'SCRIPT' || e.target.tagName === 'LINK')) report('Eine Datei wurde nicht geladen.');
    else if (!window.finanzosReady) report(e.message);
  }, true);
  setTimeout(function () { report('Zeitüberschreitung beim Start.'); }, 12000);
})();
