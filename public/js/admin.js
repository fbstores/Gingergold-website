// Admin: vraag bevestiging bij knoppen met data-confirm (zonder browser-popups die de pagina blokkeren werkt het via een tweede klik).
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-confirm]');
  if (!b) return;
  if (b.dataset.armed) return;
  e.preventDefault();
  b.dataset.armed = '1';
  var t = b.textContent; b.textContent = b.getAttribute('data-confirm'); b.classList.add('ghost');
  setTimeout(function () { delete b.dataset.armed; b.textContent = t; b.classList.remove('ghost'); }, 4000);
});

// Datumkiezer: direct openen na kiezen van een dag.
document.addEventListener('change', function (e) {
  if (e.target.matches('[data-autosubmit]') && e.target.value) e.target.form.submit();
});

// Staafgrafiek: met vinger of muis over de staven schuiven toont een pop-up met de dagwaarde.
// Op de telefoon staat in de pop-up een knop om die dag te openen; met de muis opent een klik direct.
document.querySelectorAll('.gg-chart').forEach(function (svg) {
  var wrap = svg.parentNode, tip = wrap.querySelector('.chart-tip');
  var bars = Array.prototype.slice.call(svg.querySelectorAll('a[data-tip]'));
  var W = Number(svg.dataset.w), PW = Number(svg.dataset.pw), active = -1;
  function idx(clientX) {
    var r = svg.getBoundingClientRect(), x = (clientX - r.left) / r.width * W;
    if (x < 0 || x > PW) return -1;
    return Math.min(bars.length - 1, Math.floor(x / (PW / bars.length)));
  }
  function show(i) {
    if (i < 0) return;
    if (active >= 0) bars[active].classList.remove('hl');
    active = i; var a = bars[i]; a.classList.add('hl');
    tip.textContent = a.dataset.tip;
    var go = document.createElement('a'); go.href = a.getAttribute('href'); go.textContent = /periode=maand/.test(go.href) ? 'Bekijk maand →' : 'Bekijk dag →'; go.className = 'tip-go';
    tip.appendChild(go); tip.hidden = false;
    var r = svg.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    var cx = (i + 0.5) * (PW / bars.length) / W * r.width;
    var tw = tip.offsetWidth, left = Math.max(0, Math.min(wr.width - tw, cx - tw / 2));
    tip.style.left = left + 'px';
  }
  function hide() { tip.hidden = true; if (active >= 0) bars[active].classList.remove('hl'); active = -1; }
  svg.addEventListener('pointermove', function (e) { show(idx(e.clientX)); });
  svg.addEventListener('pointerdown', function (e) { show(idx(e.clientX)); });
  svg.addEventListener('mouseleave', hide);
  svg.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-tip]'); if (!a) return;
    if (e.pointerType !== 'mouse') { e.preventDefault(); show(bars.indexOf(a)); }
  });
  document.addEventListener('pointerdown', function (e) { if (!svg.contains(e.target) && !tip.contains(e.target)) hide(); });
});

// Admin als app: service worker + meldingen op de telefoon bij nieuwe klantmail.
(function () {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/admin/sw.js', { scope: '/admin/' }).catch(function () {});
  var box = document.querySelector('[data-push]');
  if (!box) return;
  var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var text = box.querySelector('[data-push-text]'), btn = box.querySelector('[data-push-on]');
  function b64(s) { var p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); var a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  function post(url, body) { return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': box.dataset.csrf }, body: JSON.stringify(body || {}), credentials: 'same-origin' }).then(function (r) { return r.json(); }); }
  if (!('PushManager' in window) || !('Notification' in window)) {
    if (ios && !standalone) { box.hidden = false; btn.style.display = 'none'; box.querySelector('[data-push-ios]').hidden = false; }
    return;
  }
  navigator.serviceWorker.ready.then(function (reg) {
    return reg.pushManager.getSubscription().then(function (sub) {
      if (sub && Notification.permission === 'granted') { post('/admin/inbox/push', { subscription: sub.toJSON() }); return; } // al aan: verversen
      if (Notification.permission === 'denied') { box.hidden = false; btn.style.display = 'none'; text.textContent = 'Meldingen zijn geblokkeerd. Zet ze aan in de instellingen van je telefoon (meldingen voor deze app of website).'; return; }
      box.hidden = false;
      btn.addEventListener('click', function () {
        btn.disabled = true;
        Notification.requestPermission().then(function (perm) {
          if (perm !== 'granted') { text.textContent = 'Geen toestemming gekregen. Je kunt het later opnieuw proberen.'; btn.disabled = false; return; }
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(box.dataset.key) }).then(function (s) {
            return post('/admin/inbox/push', { subscription: s.toJSON() });
          }).then(function () { return post('/admin/inbox/push/test'); }).then(function () {
            text.textContent = 'Meldingen staan aan. Je krijgt nu een testmelding.'; btn.style.display = 'none';
          });
        }).catch(function (e) { text.textContent = 'Dat lukte niet: ' + e.message; btn.disabled = false; });
      });
    });
  });
})();

// Leverkalender: schakelaar per dag (Frank 9 dec), slaat direct op zonder de pagina te herladen.
function ggSwitch(cb) {
  // let op: f.action is het verborgen veld 'action', dus de url via getAttribute (anders sprong de pagina na een reload naar boven)
  var f = cb.form, act = f.querySelector('[name=action]');
  act.value = cb.checked ? 'openen' : 'sluiten';
  cb.disabled = true;
  fetch(f.getAttribute('action'), { method: 'POST', headers: { 'x-requested-with': 'fetch', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(f)), credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function (j) { cb.checked = j.open; act.value = j.open ? 'sluiten' : 'openen'; cb.disabled = false; })
    .catch(function () { f.submit(); });
}

// Inspreken in plaats van typen (Frank 9 dec): spraakherkenning van de browser, Nederlands.
// Blijft luisteren tot Frank zelf op Stop tikt (de browser stopt na een stilte; dan starten we opnieuw).
(function () {
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  document.querySelectorAll('[data-mic]').forEach(function (btn) {
    if (!SR) return; // knop blijft verborgen; het microfoontje op het toetsenbord werkt altijd
    var field = btn.closest('form').querySelector('textarea, input[type=text]');
    btn.hidden = false;
    var rec = null, on = false, base = '';
    function grow() { field.style.height = 'auto'; field.style.height = Math.max(150, field.scrollHeight + 4) + 'px'; }
    field.addEventListener('input', grow);
    function idle() { btn.textContent = '🎤 Inspreken'; btn.classList.remove('rec'); }
    function begin() {
      rec = new SR(); rec.lang = 'nl-NL'; rec.interimResults = true; rec.continuous = true;
      base = field.value ? field.value.replace(/\s*$/, ' ') : '';
      rec.onresult = function (e) { var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; field.value = base + t; grow(); };
      rec.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { on = false; idle(); } };
      rec.onend = function () { rec = null; if (on) { try { begin(); } catch (x) { on = false; idle(); } } else { idle(); field.focus(); } };
      rec.start();
    }
    btn.addEventListener('click', function () {
      if (on) { on = false; if (rec) rec.stop(); idle(); return; }
      on = true; btn.textContent = '⏹ Stop met inspreken'; btn.classList.add('rec');
      begin();
    });
  });
})();
