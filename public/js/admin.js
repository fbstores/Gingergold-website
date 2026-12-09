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
