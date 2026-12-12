// Merken in de inbox (Frank 12 dec 2026): naast Ginger Gold komt ook de mail van
// FB Bouw en Onderhoud (fbbouwenonderhoud.nl) in deze admin. Elk gesprek hoort bij één merk;
// dat bepaalt het afzenderadres, de handtekening en wat Claude over het bedrijf weet.
const settings = require('./settings');

const MERKEN = {
  gingergold: {
    key: 'gingergold', naam: 'Ginger Gold', kort: 'Ginger Gold', domein: 'gingergold.nl',
    adres: () => process.env.INBOX_EMAIL || settings.get('inbox_email') || 'info@gingergold.nl',
    handtekening: () => settings.get('inbox_signature'),
    contactOnderwerp: 'Je bericht aan Ginger Gold',
  },
  fbbouw: {
    key: 'fbbouw', naam: 'FB Bouw en Onderhoud', kort: 'FB Bouw', domein: 'fbbouwenonderhoud.nl',
    adres: () => process.env.FBBOUW_EMAIL || settings.get('fbbouw_email') || 'info@fbbouwenonderhoud.nl',
    handtekening: () => settings.get('fbbouw_signature'),
    contactOnderwerp: 'Uw bericht aan FB Bouw en Onderhoud',
  },
};
const KEYS = Object.keys(MERKEN);
const get = (key) => MERKEN[key] || MERKEN.gingergold;
const geldig = (key) => KEYS.includes(key);
// Bij welk merk hoort een ontvangstadres (info@fbbouwenonderhoud.nl -> fbbouw)? Onbekend: Ginger Gold.
function vanAdres(addr) {
  const d = String(addr || '').toLowerCase().split('@')[1] || '';
  const m = KEYS.find((k) => d === MERKEN[k].domein || d.endsWith('.' + MERKEN[k].domein));
  return m || 'gingergold';
}
const domeinen = () => KEYS.map((k) => MERKEN[k].domein);

module.exports = { MERKEN, KEYS, get, geldig, vanAdres, domeinen };
