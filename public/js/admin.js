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
