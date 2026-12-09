// Ginger Gold – kleine scripts voor de winkel (aantallen en live prijzen).
(function () {
  function euro(c) { return '€' + (c / 100).toFixed(2).replace('.', ','); }
  var blocks = document.querySelectorAll('[data-product]');
  var totalEl = document.querySelector('[data-total]');
  var fresh = document.querySelector('[data-freshnote]');
  var saveEl = document.querySelector('[data-save]');
  function update() {
    var total = 0, bottles = 0, saved = 0;
    blocks.forEach(function (b) {
      var tiers = JSON.parse(b.getAttribute('data-tiers'));
      var sub = b.getAttribute('data-sub') === '1';
      var min = Number(b.getAttribute('data-min'));
      var input = b.querySelector('input[type=number]');
      var qty = Math.max(0, Math.floor(Number(input.value) || 0));
      var t = tiers[0];
      tiers.forEach(function (x) { if (qty >= x.min) t = x; });
      var unit = sub ? t.sub_price : t.price;
      b.querySelectorAll('tr[data-min]').forEach(function (tr) { tr.classList.toggle('on', qty > 0 && Number(tr.getAttribute('data-min')) === t.min); });
      var line = b.querySelector('[data-line]');
      if (!qty) line.innerHTML = '';
      else if (qty < min) line.innerHTML = '<span style="color:var(--danger)">Minimaal ' + min + ' stuks.</span>';
      else line.innerHTML = qty + ' × ' + euro(unit) + ' = <b>' + euro(qty * unit) + '</b>';
      if (qty >= min) { total += qty * unit; saved += qty * (tiers[0].price - unit); }
      if (b.querySelector('h3').textContent.indexOf('Fles') === 0) bottles = qty;
    });
    if (totalEl) totalEl.textContent = euro(total);
    // Frank (9 dec): korting pas laten zien als je iets kiest, t.o.v. de losse prijs van 1 stuk.
    if (saveEl) { saveEl.hidden = saved <= 0; saveEl.textContent = saved > 0 ? 'Je bespaart ' + euro(saved) : ''; }
    if (fresh) fresh.hidden = bottles < 6;
  }
  document.querySelectorAll('[data-qty]').forEach(function (q) {
    var input = q.querySelector('input');
    q.querySelectorAll('button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var step = Number(btn.getAttribute('data-step'));
        var b = q.closest('[data-product]');
        var min = b ? Number(b.getAttribute('data-min')) : 1;
        var v = Math.max(0, Math.floor(Number(input.value) || 0));
        if (step > 0 && v === 0) v = min; else if (step < 0 && v <= min) v = 0; else v += step;
        input.value = v;
        update();
      });
    });
    input.addEventListener('input', update);
  });
  if (blocks.length) update();
  if (document.querySelector('.sticky-bar')) document.body.classList.add('has-sticky');
})();
