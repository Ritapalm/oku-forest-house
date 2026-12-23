/**
 * ōku Forest House: emails after an online payment.
 * Runs in Rita's Google account, attached to the Google Sheet "ōku website bookings".
 *
 * 1. The website sends the booking details here when a guest presses a pay button. They are saved as "waiting".
 * 2. This script asks Stripe and ifthenpay whether that reference was really paid, and how much.
 * 3. Paid in full: the guest gets the email (for a gift card, the gift letter) and Rita gets the details.
 *    Paid a different amount: only Rita gets an email, and nothing goes to the guest.
 *
 * Nothing is ever emailed to a guest before the payment is found, so the public address can't be used to send spam.
 * Keys live in Project Settings > Script properties, never in this file: STRIPE_KEY (restricted, read-only). IFTHENPAY_KEY is only for payments through ifthenpay.
 */
const PAYMENT_LINK = 'plink_1UpcmEBaCfqGMnGaC8kmmWwW';
const SITE = 'https://okuforesthouse.com/';
const CARD_IMG = 'https://raw.githubusercontent.com/Ritapalm/oku-forest-house/82cc2a95821630c9422d3c0edf72d4dd9edfab43/img/email/'; // photo half of the gift card, by colour and language
const COLS = ['ref', 'created', 'status', 'kind', 'name', 'email', 'phone', 'expected', 'paid', 'method', 'paid at', 'order', 'token'];
const DAYS = 12; // how long to keep looking for a payment: a Multibanco reference lasts 7 days and the bank can take 4 more
const PACKS = {
  weekend: { price: 215, en: '2-night weekend', pt: 'Fim de semana, 2 noites' },
  weekdays: { price: 250, en: '3-night weekdays', pt: 'Dias da semana, 3 noites' },
  week: { price: 495, en: 'Week stay', pt: 'Semana' }
};
const EXTRAS = {
  breakfast: { en: 'Breakfast for two', pt: 'Pequeno-almoço para dois', price: q => 20 * q, q: { 1: ['1 morning', '1 manhã'], 2: ['2 mornings', '2 manhãs'], 3: ['3 mornings', '3 manhãs'], 7: ['1 week', '1 semana'] } },
  dinner: { en: 'Dinner for two', pt: 'Jantar para dois', price: q => 60 * q, q: { 1: ['1 evening', '1 noite'], 2: ['2 evenings', '2 noites'], 3: ['3 evenings', '3 noites'], 7: ['1 week', '1 semana'] } },
  person: { en: 'Extra person', pt: 'Pessoa extra', price: q => q === 2 ? 50 : 35, q: { 1: ['1 person', '1 pessoa'], 2: ['2 people', '2 pessoas'] } },
  welcome: { en: 'Special welcome package', pt: 'Pacote especial de boas-vindas', price: () => 20, q: { 1: null } }
};

/* ---------- from the website ---------- */

function doGet() { return out_('ok'); }

function doPost(e) {
  try {
    const o = clean_(JSON.parse(e.postData.contents.slice(0, 20000)));
    if (!o) return out_('ignored');
    save_(o);
    if (o.a === 'check') checkPayments_(o.ref);
    return out_('ok');
  } catch (err) {
    console.error(err);
    return out_('error');
  }
}

function out_(t) { return ContentService.createTextOutput(t); }

/** Keeps only the fields we know, at sensible lengths. Prices of gift cards and SHE Xcape deposits are worked out here, not trusted. */
function clean_(d) {
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n);
  const o = { a: d.a === 'check' ? 'check' : 'order', ref: s(d.ref, 20), token: s(d.token, 40), lang: d.lang === 'pt' ? 'pt' : 'en', name: s(d.name, 90).replace(/\n/g, ' '), email: s(d.email, 120), phone: s(d.phone, 30) };
  const m = /^(OKU|GIFT|SHX)[A-Z0-9]{4,8}$/.exec(o.ref);
  if (!m || !okEmail_(o.email) || !o.token) return null;
  o.kind = { OKU: 'stay', GIFT: 'gift', SHX: 'she' }[m[1]];
  o.lines = (Array.isArray(d.lines) ? d.lines : []).slice(0, 20).map(l => [s(l[0], 60), s(l[1], 700)]).filter(l => l[1]);
  if (o.kind === 'gift') {
    const g = d.gift || {}, x = [];
    o.gift = { to: s(g.to, 90), from: s(g.from, 90), msg: s(g.msg, 1500), toEmail: okEmail_(s(g.toEmail, 120)) ? s(g.toEmail, 120) : '', extras: x };
    let sum;
    if (Object.prototype.hasOwnProperty.call(PACKS, g.pack)) { o.gift.pack = g.pack; sum = PACKS[g.pack].price; }
    else { sum = o.gift.value = Math.round(Number(g.value) * 100) / 100; if (!(sum >= 25 && sum <= 10000)) return null; }
    (Array.isArray(g.extras) ? g.extras : []).slice(0, 4).forEach(([k, q]) => {
      q = Number(q) || 1;
      if (Object.prototype.hasOwnProperty.call(EXTRAS, k) && q in EXTRAS[k].q && !x.some(y => y[0] === k)) { x.push([k, q]); sum += EXTRAS[k].price(q); }
    });
    o.expected = sum;
  } else if (o.kind === 'she') {
    const n = Math.floor(Number(d.guests));
    if (!(n >= 1 && n <= 4)) return null;
    o.expected = 250 * n;
  } else {
    o.expected = Math.round(Number(d.amount) * 100) / 100;
    if (!(o.expected >= 1 && o.expected <= 20000)) return null;
  }
  return o;
}

function okEmail_(v) { return /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/.test(v); }

/* ---------- the sheet ---------- */

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Bookings');
  if (!sh) { sh = ss.insertSheet('Bookings'); sh.appendRow(COLS); sh.setFrozenRows(1); sh.getRange('A:M').setNumberFormat('@'); }
  return sh;
}

function rows_() {
  return sheet_().getDataRange().getValues().slice(1).map((v, i) => {
    const r = { row: i + 2 };
    COLS.forEach((c, j) => { r[c] = v[j]; });
    return r;
  });
}

function set_(row, col, v) { sheet_().getRange(row, COLS.indexOf(col) + 1).setValue(v); }

/** A leading ' stops a guest's text from running as a formula in the sheet. */
function cell_(v) { return /^[=+\-@]/.test(v) ? "'" + v : v; }

function save_(o) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const all = rows_(), old = all.filter(r => r.ref === o.ref)[0];
    if (old && (old.token !== o.token || old.status !== 'waiting')) return; // someone else's reference, or already handled
    if (!old && all.filter(r => r.status === 'waiting').length > 2000) throw new Error('Too many unpaid bookings waiting');
    const v = [o.ref, old ? old.created : new Date().toISOString(), 'waiting', o.kind, cell_(o.name), cell_(o.email), cell_(o.phone), o.expected.toFixed(2), '', '', '', JSON.stringify(o), o.token];
    const sh = sheet_();
    if (old) sh.getRange(old.row, 1, 1, v.length).setValues([v]); else sh.appendRow(v);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
}

/* ---------- payments ---------- */

/** Runs every 5 minutes. */
function everyFiveMinutes() {
  checkPayments_();
  if (new Date().getMinutes() < 5) paidWithoutDetails_();
}

/** Once an hour: tells Rita about a website payment whose booking details never arrived here. */
function paidWithoutDetails_() {
  const start = Number(PropertiesService.getScriptProperties().getProperty('START')) || Date.now();
  const from = Math.max(start, Date.now() - DAYS * 864e5), paid = {}, known = {};
  [stripe_, ifthenpay_].forEach(f => { try { f(from, paid); } catch (err) { console.error(err); } });
  rows_().forEach(r => { known[r.ref] = 1; });
  Object.keys(paid).filter(ref => /^(OKU|GIFT|SHX)[A-Z0-9]{4,8}$/.test(ref) && !known[ref]).forEach(ref => {
    const p = paid[ref], lines = [['Reference', ref], ['Paid', eur_(p.amount) + ' · ' + p.method], ['When', p.at]];
    send_({ to: Session.getEffectiveUser().getEmail(), subject: 'Paid, but details missing · ' + eur_(p.amount) + ' · ' + ref, html: page_('en', 'A payment without booking details', p_('This payment came from the website, but the guest\u2019s details didn\u2019t reach us and the guest got no email. Look it up in Stripe or ifthenpay to find who paid.') + table_(lines)), text: lines.map(l => l.join(': ')).join('\n') });
    sheet_().appendRow([ref, new Date().toISOString(), 'no details', '', '', '', '', '', p.amount.toFixed(2), p.method, p.at, '', '']);
  });
}

function checkPayments_(only) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const since = Date.now() - DAYS * 864e5;
    const waiting = rows_().filter(r => ['waiting', 'email failed', 'guest emailed'].indexOf(r.status) > -1 && Date.parse(r.created) > since && (!only || r.ref === only));
    if (!waiting.length) return;
    const from = Math.min.apply(null, waiting.map(r => Date.parse(r.created))) - 36e5;
    const paid = {};
    [stripe_, ifthenpay_].forEach(f => { try { f(from, paid); } catch (err) { console.error(err); } });
    waiting.forEach(r => { if (paid[r.ref]) settle_(r, paid[r.ref]); });
  } finally { lock.releaseLock(); }
}

/** paid[ref] = { amount in euros, method, at } */
function stripe_(from, paid) {
  const key = PropertiesService.getScriptProperties().getProperty('STRIPE_KEY');
  if (!key) return;
  let after = '';
  for (let i = 0; i < 10; i++) {
    const url = 'https://api.stripe.com/v1/checkout/sessions?limit=100&status=complete&payment_link=' + PAYMENT_LINK + '&created[gte]=' + Math.floor(from / 1000) + after;
    const j = getJson_(encodeURI(url), { headers: { Authorization: 'Bearer ' + key } });
    j.data.forEach(s => {
      const ref = String(s.client_reference_id || '').split('_')[0];
      if (ref && s.payment_status === 'paid' && s.currency === 'eur') paid[ref] = { amount: s.amount_total / 100, method: 'Stripe', at: new Date(s.created * 1000).toISOString() };
    });
    if (!j.has_more) return;
    after = '&starting_after=' + j.data[j.data.length - 1].id;
  }
}

function ifthenpay_(from, paid) {
  const key = PropertiesService.getScriptProperties().getProperty('IFTHENPAY_KEY');
  if (!key) return;
  const d = t => Utilities.formatDate(new Date(t), 'Europe/Lisbon', 'dd-MM-yyyy HH:mm:ss');
  const j = getJson_('https://api.ifthenpay.com/v2/payments/read', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ boKey: key, dateStart: d(from), dateEnd: d(Date.now() + 36e5) }) });
  (j.payments || []).forEach(p => {
    if (p.orderId) paid[p.orderId] = { amount: Number(p.amount), method: (/MBWAY/i.test(p.entity) ? 'MB WAY' : /CCARD/i.test(p.entity) ? 'Card' : 'Multibanco') + ' (ifthenpay)', at: String(p.paymentDate) };
  });
}

function getJson_(url, opt) {
  const r = UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true }, opt));
  if (r.getResponseCode() !== 200) throw new Error(url.split('?')[0] + ' answered ' + r.getResponseCode());
  return JSON.parse(r.getContentText());
}

function settle_(r, p) {
  const o = JSON.parse(r.order), full = Math.abs(p.amount - o.expected) < 0.005;
  set_(r.row, 'paid', p.amount.toFixed(2)); set_(r.row, 'method', p.method); set_(r.row, 'paid at', p.at);
  try {
    if (full && r.status !== 'guest emailed') guestEmails_(o, p).forEach(send_);
    set_(r.row, 'status', full ? 'guest emailed' : 'amount differs');
    SpreadsheetApp.flush();
  } catch (err) {
    console.error(err); set_(r.row, 'status', 'email failed'); SpreadsheetApp.flush(); return; // tried again in 5 minutes
  }
  try { send_(ritaEmail_(o, p, full)); if (full) set_(r.row, 'status', 'done'); } catch (err) { console.error(err); }
}

function send_(m) { MailApp.sendEmail({ to: m.to, subject: m.subject, htmlBody: m.html, body: m.text, name: 'ōku Forest House', replyTo: m.replyTo || Session.getEffectiveUser().getEmail() }); }

/* ---------- emails ---------- */

function esc_(t) { return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function eur_(n, lang) { const t = n % 1 ? n.toFixed(2) : String(n); return '€' + (lang === 'pt' ? t.replace('.', ',') : t); }
const SERIF = "font-family:Fraunces,Georgia,'Times New Roman',serif;color:#5a3d26;";
const BTN = 'display:inline-block;padding:13px 24px;border-radius:999px;font-weight:700;text-decoration:none;font-size:16px;margin:4px 8px 4px 0;';

/** The shared look: photo-free, sage header with the logo, cream page. */
function page_(lang, title, inner) {
  return '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="only light"></head>' +
    '<body style="margin:0;padding:0;background:#e8dcc6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#e8dcc6"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#f6f0e4;border-radius:20px;overflow:hidden">' +
    '<tr><td align="center" style="background:#7b8971;padding:26px 20px 22px"><img src="' + SITE + 'img/logo-cream.png" width="96" alt="ōku Forest House" style="display:block;border:0;color:#f6f0e4;font:600 28px Georgia,serif">' +
    '<div style="font:600 12px Georgia,serif;letter-spacing:.2em;color:#f6f0e4;padding-top:8px">FOREST HOUSE</div></td></tr>' +
    '<tr><td style="padding:30px 28px 34px;font:16px/1.6 Karla,Helvetica,Arial,sans-serif;color:#2f241a"><h1 style="' + SERIF + 'font-size:28px;line-height:1.2;margin:0 0 14px">' + title + '</h1>' + inner + '</td></tr></table>' +
    '<div style="font:13px/1.6 Helvetica,Arial,sans-serif;color:#6a5a47;padding:16px">ōku Forest House · Monchique, Algarve, Portugal<br><a href="' + SITE + (lang === 'pt' ? 'pt.html' : '') + '" style="color:#7d5a33">okuforesthouse.com</a></div></td></tr></table></body></html>';
}

function table_(lines) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;background:#efe6d4;border-radius:14px">' + lines.map((l, i) =>
    '<tr><td valign="top" style="padding:10px 8px 10px 18px;color:#6a5a47;font-size:15px;width:36%;' + (i ? 'border-top:1px solid #d6c7ad' : '') + '">' + esc_(l[0]) + '</td><td valign="top" style="padding:10px 18px 10px 8px;font-weight:700;font-size:15px;' + (i ? 'border-top:1px solid #d6c7ad' : '') + '">' + esc_(l[1]).replace(/\n/g, '<br>') + '</td></tr>').join('') + '</table>';
}

function p_(t) { return '<p style="margin:0 0 14px">' + t + '</p>'; }

function guestEmails_(o, p) {
  const pt = o.lang === 'pt', L = (en, por) => pt ? por : en, hi = esc_(o.name.split(' ')[0] || '');
  const bye = p_(L('Any questions? Just reply to this email.<br><br>ōku Forest House', 'Alguma dúvida? Basta responder a este email.<br><br>ōku Forest House'));
  const pay = [L('Paid', 'Pago'), eur_(p.amount, o.lang)], ref = [L('Reference', 'Referência'), o.ref];
  const mail = (to, subject, title, inner, text) => ({ to: to, subject: subject, html: page_(o.lang, title, inner), text: text });

  if (o.kind === 'gift') {
    const to = o.gift.toEmail || o.email, letter = letter_(o), list = [mail(to, L('A gift for you from ōku Forest House', 'Uma prenda para si da ōku Forest House'), letter.title, letter.inner, letter.text)];
    if (o.gift.toEmail && o.gift.toEmail.toLowerCase() !== o.email.toLowerCase()) {
      const sent = p_(L('Thank you! Your payment has arrived and the gift letter is on its way to <b>' + esc_(to) + '</b>. Here is a copy for you.', 'Obrigada! Recebemos o seu pagamento e a carta-presente foi enviada para <b>' + esc_(to) + '</b>. Aqui fica uma cópia para si.')) + table_([pay, ref]);
      list.push(mail(o.email, L('Your ōku gift card has been sent', 'O seu vale-presente ōku foi enviado'), L('Your gift is on its way', 'A sua prenda vai a caminho'), sent + '<hr style="border:0;border-top:1px solid #d6c7ad;margin:26px 0">' + '<h2 style="' + SERIF + 'font-size:23px;margin:0 0 12px">' + letter.title + '</h2>' + letter.inner, letter.text));
    }
    return list;
  }
  const lines = o.lines.concat([pay, ref]), text = lines.map(l => l[0] + ': ' + l[1]).join('\n');
  if (o.kind === 'she') return [mail(o.email, L('We’ve received your SHE Xcape deposit', 'Recebemos o sinal do seu SHE Xcape'), L('Thank you' + (hi ? ', ' + hi : '') + '!', 'Obrigada' + (hi ? ', ' + hi : '') + '!'),
    p_(L('Your SHE Xcape deposit has arrived. Here are your details:', 'Recebemos o sinal do seu SHE Xcape. Aqui estão os seus dados:')) + table_(lines) +
    p_(L('We’ll get in touch shortly. We’ll confirm your Xcape once at least six guests have booked. Please pay the remaining balance within 72 hours of receiving our confirmation, and wait for it before booking travel.', 'Entraremos em contacto em breve. Confirmamos o seu Xcape quando houver pelo menos seis reservas. Pague o restante no prazo de 72 horas após a nossa confirmação e espere por ela antes de comprar viagens.')) +
    p_(L('If your Xcape doesn’t go ahead, you can choose a full refund of your deposit or transfer it to a later SHE Xcape date.', 'Se o seu Xcape não se realizar, pode escolher o reembolso total do sinal ou transferi-lo para uma data futura do SHE Xcape.')) + bye, text)];
  return [mail(o.email, L('We’ve received your payment · ōku Forest House', 'Recebemos o seu pagamento · ōku Forest House'), L('Thank you' + (hi ? ', ' + hi : '') + '!', 'Obrigada' + (hi ? ', ' + hi : '') + '!'),
    p_(L('Your payment has arrived. Here are your booking details:', 'Recebemos o seu pagamento. Aqui estão os dados da sua reserva:')) + table_(lines) +
    p_(L('We’ll be in touch to help you prepare for your arrival and stay.', 'Entraremos em contacto para preparar a sua chegada e estadia.')) + bye, text)];
}

/** The gift letter from the gift cards page, with the real gift, message and code. */
function letter_(o) {
  const g = o.gift, pt = o.lang === 'pt', i = pt ? 1 : 0, L = (en, por) => pt ? por : en;
  const show = g.pack ? PACKS[g.pack][o.lang] : eur_(g.value, o.lang), sub = g.pack ? L('for 2 people', 'para 2 pessoas') : L('off your total stay', 'a descontar no total da estadia');
  const extras = g.extras.map(([k, q]) => EXTRAS[k][o.lang] + (EXTRAS[k].q[q] ? ', ' + EXTRAS[k].q[q][i] : ''));
  const bg = !g.pack ? '#90a78a' : { weekend: '#c98f6b', weekdays: '#e9b949', week: '#6b7550' }[g.pack], ink = g.pack === 'weekdays' ? '#4a3320' : '#fffaf0';
  const color = !g.pack ? 'sage' : { weekend: 'clay', weekdays: 'sun', week: 'olive' }[g.pack], gift = L('A gift for you', 'Uma prenda para si');
  const card = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + bg + ';border-radius:20px;overflow:hidden;margin:20px 0"><tr><td valign="middle" style="padding:26px 0 0 26px;color:' + ink + '">' +
    '<img src="' + SITE + 'img/logo-cream.png" width="64" alt="ōku" style="display:block;border:0;color:#fffaf0"><div style="font:italic 18px Georgia,serif;padding-top:26px">' + L('Monchique hills', 'Serra de Monchique') + '</div>' +
    '<div style="font:600 ' + (g.pack ? 27 : 46) + 'px/1.15 Fraunces,Georgia,serif;padding-top:6px">' + esc_(show) + '</div><div style="font-size:16px;padding-top:4px">' + sub + '</div></td>' +
    '<td width="55%" valign="top" align="right" style="padding:0;width:55%"><img src="' + CARD_IMG + 'gift-card-' + color + '-' + o.lang + '.jpg" width="298" alt="' + gift + '" style="display:block;border:0;width:100%;max-width:298px;height:auto;border-radius:0 20px 0 0;color:' + ink + '"></td></tr>' +
    '<tr><td colspan="2" align="right" style="padding:6px 20px 14px;font-size:14px;color:' + ink + '"><a href="' + SITE + '" style="color:' + ink + ';text-decoration:none">www.okuforesthouse.com</a></td></tr></table>';
  const wa = 'https://wa.me/351939057999', h = t => '<h2 style="' + SERIF + 'font-size:19px;margin:22px 0 8px">' + t + '</h2>';
  const msg = g.to || g.from || g.msg ? '<div style="margin:0 0 20px;padding:16px 20px;border-left:3px solid #d2b07a;background:#efe6d4;border-radius:0 12px 12px 0">' + (g.to ? '<b>' + L('For ', 'Para ') + esc_(g.to) + '</b><br>' : '') + (g.msg ? esc_(g.msg).replace(/\n/g, '<br>') + '<br>' : '') + (g.from ? '<i>' + L('From ', '') + esc_(g.from) + '</i>' : '') + '</div>' : '';
  const steps = L(
    ['Message us on <a href="' + wa + '" style="color:#7d5a33">WhatsApp at +351 939 057 999</a> with your gift code and the dates you would like.', 'We will confirm availability and reserve your room.', 'On arrival, show this letter, printed or on your phone.'],
    ['Envie-nos uma mensagem pelo <a href="' + wa + '" style="color:#7d5a33">WhatsApp para +351 939 057 999</a> com o código do vale e as datas que prefere.', 'Confirmamos a disponibilidade e reservamos o seu quarto.', 'À chegada, mostre esta carta, impressa ou no telemóvel.']);
  const inner = msg + L(
    p_('A few slow days in the Monchique hills, Algarve, Portugal are waiting for you. ōku is a boutique guest house on a forested hill between Caldas de Monchique and Monchique town, looking south over the cork oaks to the Atlantic.') +
    p_('Expect to be lodged in our master en-suite bedroom, tucked away from the social spaces of the guest house. Enjoy, optionally, breakfast on the terrace with panoramic views, our forest garden with pool, forest trails from the door and magnificent sunsets over the mountains.') +
    p_('The house is pet friendly, so your dog is welcome too. Just let us know beforehand, and Oscar and Olivia, our resident French bulldogs, will be there to greet you. The Algarve beaches are 30 minutes away and the west coast 40 minutes, which makes our location ideal to explore the area.'),
    p_('Uns dias tranquilos na serra de Monchique, no Algarve, em Portugal, esperam por si. A ōku é uma guest house estilo boutique numa colina arborizada entre as Caldas de Monchique e a vila de Monchique, virada a sul sobre os sobreiros até ao Atlântico.') +
    p_('Ficará alojado(a) no nosso Master En-Suite com casa de banho privativa, resguardado das zonas comuns da casa. Desfrute, se quiser, do pequeno-almoço no terraço com vista panorâmica, do nosso jardim na floresta com piscina, dos trilhos na floresta à porta e de pores do sol magníficos sobre as montanhas.') +
    p_('A casa aceita animais, por isso o seu cão também é bem-vindo. Basta avisar-nos com antecedência, e o Oscar e a Olivia, os nossos buldogues franceses residentes, estarão cá para o receber. As praias do Algarve ficam a 30 minutos e a costa oeste a 40 minutos, o que torna a nossa localização ideal para explorar a região.')) + card +
    '<div style="padding:16px 18px;border:1px dashed #b9a684;border-radius:12px;background:#efe6d4"><b>' + L('Your gift:', 'A sua prenda:') + '</b> ' + esc_(show) + ' ' + sub + '<br>' +
    (extras.length ? '<b>' + L('Extras included:', 'Extras incluídos:') + '</b><br>' + extras.map(x => '&nbsp;• ' + esc_(x)).join('<br>') + '<br>' : '') +
    (g.pack ? '' : L('This amount will be deducted from the total cost of your stay.', 'Este valor será descontado no custo total da sua estadia.') + '<br>') + '<b>' + L('Gift code:', 'Código do vale:') + '</b> <span style="font:700 18px Consolas,monospace;letter-spacing:.06em">' + o.ref + '</span></div>' +
    h(L('How to redeem your gift', 'Como utilizar o seu vale')) + '<ol style="margin:0 0 20px;padding-left:22px">' + steps.map(s => '<li style="margin:6px 0">' + s + '</li>').join('') + '</ol>' +
    '<a href="' + wa + '" style="' + BTN + 'background:#6b7550;color:#ffffff">' + L('Message us on WhatsApp', 'Fale connosco no WhatsApp') + '</a><a href="' + SITE + (pt ? 'pt.html' : '') + '" style="' + BTN + 'border:1.5px solid #d6c7ad;color:#5a3d26">' + L('Visit okuforesthouse.com', 'Visite okuforesthouse.com') + '</a>' +
    '<p style="margin:20px 0 0">' + L('We look forward to welcoming you to ōku.<br>Rita, your host', 'Esperamos recebê-lo(a) em breve na ōku.<br>Rita, a sua anfitriã') + '</p>';
  const title = L('A gift of sunshine and forest peace', 'Uma prenda de sol e paz na floresta');
  const text = [title, g.to && L('For ', 'Para ') + g.to, g.msg, g.from && L('From ', '') + g.from, L('Your gift: ', 'A sua prenda: ') + show + ' ' + sub, extras.join('\n'), L('Gift code: ', 'Código do vale: ') + o.ref, 'WhatsApp +351 939 057 999', SITE].filter(Boolean).join('\n');
  return { title: title, inner: inner, text: text };
}

function ritaEmail_(o, p, full) {
  const what = { stay: 'Stay', gift: 'Gift card', she: 'SHE Xcape deposit' }[o.kind], g = o.gift;
  const lines = [['Paid', eur_(p.amount) + ' · ' + p.method], ['Expected', eur_(o.expected)], ['Name', o.name], ['Email', o.email], ['Phone', o.phone], ['Language', o.lang === 'pt' ? 'Portuguese' : 'English']]
    .concat(g ? [['Gift', g.pack ? PACKS[g.pack].en : eur_(g.value)], ['Extras', g.extras.map(([k, q]) => EXTRAS[k].en + (EXTRAS[k].q[q] ? ', ' + EXTRAS[k].q[q][0] : '')).join('\n')], ['To', g.to], ['From', g.from], ['Message', g.msg], ['Letter sent to', full ? g.toEmail || o.email : '']] : o.lines, [['Reference', o.ref]]).filter(l => l[1]);
  const note = !full ? '<b style="color:#a3301c">The amount paid is not the amount expected.</b> Nothing was emailed to the guest. Please check the payment before you confirm anything.'
    : o.kind === 'gift' ? 'The gift letter was emailed automatically. There is nothing you need to do.'
    : o.kind === 'she' ? 'The guest got an email with these details. Reply to this email to write to them.'
    : 'The guest got an email with these details saying you’ll be in touch about their stay. Check the dates and price, block the dates, then reply to this email to write to them.';
  return { to: Session.getEffectiveUser().getEmail(), replyTo: o.email, subject: (full ? 'Paid: ' : 'CHECK AMOUNT: ') + what + ' · ' + eur_(p.amount) + ' · ' + (o.name || o.email) + ' · ' + o.ref, html: page_('en', what + (full ? ' paid' : ': check the amount'), p_(note) + table_(lines)), text: lines.map(l => l[0] + ': ' + l[1]).join('\n') };
}

/* ---------- run by hand, once ---------- */

/** Creates the sheet and the 5-minute check. Safe to run again. */
function setup() {
  sheet_();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('START')) props.setProperty('START', String(Date.now()));
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('everyFiveMinutes').timeBased().everyMinutes(5).create();
}

/** Checks that the Stripe key works. Shows only how many payments it can see. */
function testStripe() {
  const key = PropertiesService.getScriptProperties().getProperty('STRIPE_KEY') || '';
  console.log('Key saved: ' + !!key + ', limited key: ' + /^rk_live_/.test(key));
  const paid = {}; stripe_(Date.now() - 30 * 864e5, paid);
  console.log('Stripe answered. Website payments in the last 30 days: ' + Object.keys(paid).length);
}

/** Emails samples to Rita only. */
function sendSamplesToMe() {
  const me = Session.getEffectiveUser().getEmail();
  samples_(me).forEach(([o, p, full]) => { if (full) guestEmails_(o, p).forEach(send_); send_(ritaEmail_(o, p, full)); });
}

function samples_(me) {
  const b = { token: 't', name: 'Ana Silva', email: me, phone: '+351 900 000 000' }, mk = (d, amount) => { const o = clean_(Object.assign({}, b, d)); return [o, { amount: amount, method: 'Stripe', at: '' }, Math.abs(amount - o.expected) < 0.005]; };
  return [
    mk({ ref: 'GIFTSAMPLE', lang: 'en', gift: { value: 100, to: 'Maria', from: 'Ana', msg: 'Happy birthday! Enjoy a few slow days in the forest.', extras: [['breakfast', 2]] } }, 140),
    mk({ ref: 'GIFTAMOSTR', lang: 'pt', gift: { pack: 'weekend', to: 'Maria', from: 'Ana', msg: 'Parabéns! Aproveita uns dias de descanso na floresta.', extras: [['welcome', 1]] } }, 235),
    mk({ ref: 'OKUSAMPLE', lang: 'en', amount: 332.5, lines: [['Room', 'Deluxe Double or Twin with Patio'], ['Arrival', '3/04/2027'], ['Departure', '7/04/2027'], ['Nights', '4 nights'], ['Guests', '2 guests'], ['Extras', '1 × Large bottle of water']] }, 332.5),
    mk({ ref: 'SHXSAMPLE', lang: 'en', guests: 2, lines: [['Dates', 'Spring Xcape · 9–14 May 2027'], ['Room', 'Triple room'], ['Guests', '2']] }, 1)
  ];
}
