// Heel kleine markdown-omzetter voor de teksten in docs/ (koppen, lijsten, vet, alinea's).
const { esc } = require('./html');
function inline(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>'); }
function md(text) {
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of text.split('\n')) {
    let m;
    if (!line.trim() || line.trim() === '---') { close(); continue; }
    if ((m = line.match(/^(#{2,4})\s+(.*)/))) { close(); const l = m[1].length; out.push(`<h${l}>${inline(m[2])}</h${l}>`); continue; }
    if ((m = line.match(/^\d+\.\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = line.match(/^\s*-\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    close(); out.push(`<p>${inline(line)}</p>`);
  }
  close();
  return out.join('\n');
}
// Pak een sectie (## kop) uit een document.
function section(text, heading) {
  const start = text.indexOf('\n## ' + heading);
  if (start < 0) return '';
  const rest = text.slice(start + 1);
  const end = rest.indexOf('\n## ', 3);
  return (end < 0 ? rest : rest.slice(0, end)).replace(/^## .*\n/, '');
}
module.exports = { md, section };
