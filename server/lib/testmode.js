// Testmodus (Frank 9 dec): wie in de admin is ingelogd, kan op de echte site bestellen met een nagebootste betaling,
// ook als bestellen voor klanten nog dicht is. Zulke bestellingen krijgen test_mode = 1 en een eigen factuurreeks (T...).
const { AsyncLocalStorage } = require('async_hooks');
const settings = require('./settings');
const als = new AsyncLocalStorage();

function middleware(req, res, next) {
  const on = !!(req.session && req.session.adminId && settings.get('admin_testmode'));
  als.run({ on }, next);
}
const on = () => { const s = als.getStore(); return !!(s && s.on); };

module.exports = { middleware, on };
