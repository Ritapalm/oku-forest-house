/* Card payments with Stripe. Paste the Stripe payment link between the quotes to switch card payment on
   everywhere (stays, gift cards, SHE Xcape). Leave it empty and the card buttons stay hidden.
   The link is public, not a secret. Never put a Stripe secret key (sk_... or rk_...) in this repository. */
window.OKU_CARD_LINK = 'https://buy.stripe.com/8x200i9cbdxb6F97KK3ks00';

/* true: MB WAY and Multibanco are switched on in Stripe too, so there is one pay button and no ifthenpay.
   false: Stripe takes cards, and a second button takes MB WAY and Multibanco through ifthenpay. */
window.OKU_STRIPE_ALL = true;
/* Shows the wording that matches: data-mb (no Stripe), data-card (Stripe for cards only), data-all (everything on Stripe). */
window.okuPayText = () => {
  const on = !window.OKU_CARD_LINK ? 'data-mb' : window.OKU_STRIPE_ALL ? 'data-all' : 'data-card';
  document.querySelectorAll('[data-mb],[data-card],[data-all]').forEach(x => { x.hidden = !x.hasAttribute(on); });
  if (on === 'data-all') ['cartcard', 'g-card', 'card'].forEach(id => { const x = document.getElementById(id); if (x && !(x.nextElementSibling || x).classList.contains('payics')) x.insertAdjacentHTML('afterend', payIcons()); });
};
/* Small signs for the ways to pay on Stripe, shown under the pay button. */
function payIcons() {
  const pt = document.documentElement.lang.slice(0, 2) === 'pt', F = 'font-family="Arial,Helvetica,sans-serif" text-anchor="middle"';
  const box = (w, inner) => '<svg viewBox="0 0 ' + w + ' 30" width="' + w + '" height="30" aria-hidden="true"><rect x=".5" y=".5" width="' + (w - 1) + '" height="29" rx="5" fill="#fff" stroke="#d8ccb4"/>' + inner + '</svg>';
  const visa = box(46, '<text x="23" y="20.5" ' + F + ' font-size="15" font-weight="900" font-style="italic" fill="#1434cb">VISA</text>');
  const mc = box(46, '<circle cx="18.5" cy="15" r="8.5" fill="#eb001b"/><circle cx="27.5" cy="15" r="8.5" fill="#f79e1b"/><path d="M23 7.8a8.5 8.5 0 0 1 0 14.4 8.5 8.5 0 0 1 0-14.4z" fill="#ff5f00"/>');
  const way = box(74, '<path d="M8 11V9.5A3.5 3.5 0 0 1 11.5 6h15A3.5 3.5 0 0 1 30 9.5V11M8 19v1.5A3.5 3.5 0 0 0 11.5 24h15a3.5 3.5 0 0 0 3.5-3.5V19" fill="none" stroke="#e2001a" stroke-width="2.2" stroke-linecap="round"/><text x="19" y="19.3" ' + F + ' font-size="12" font-weight="700" fill="#1d1d1b">MB</text><text x="50" y="19.8" ' + F + ' font-size="13" font-weight="700" fill="#1d1d1b">WAY</text>');
  const mb = box(46, '<path d="M10 8.5V8a3 3 0 0 1 3-3h20a3 3 0 0 1 3 3v.5M10 21.5v.5a3 3 0 0 0 3 3h20a3 3 0 0 0 3-3v-.5" fill="none" stroke="#3b6fb6" stroke-width="2.2" stroke-linecap="round"/><text x="23" y="20" ' + F + ' font-size="14" font-weight="700" fill="#1d1d1b">MB</text>');
  const one = (pics, name) => '<li><span>' + pics + '</span>' + name + '</li>';
  return '<ul class="payics" aria-label="' + (pt ? 'Formas de pagamento' : 'Ways to pay') + '">' + one(visa + mc, pt ? 'Cartão' : 'Card') + one(way, 'MB WAY') + one(mb, 'Multibanco') + '</ul>';
}
document.head.insertAdjacentHTML('beforeend', '<style>.payics{display:flex;flex-wrap:wrap;justify-content:center;gap:10px 18px;list-style:none;margin:14px 0 4px;padding:0}.payics li{display:flex;flex-direction:column;align-items:center;gap:5px;margin:0;padding:0;font-size:13px;line-height:1.2}.payics span{display:flex;gap:4px}.payics svg{display:block}[hidden]+.payics{display:none}</style>');

/* Page address for paying `amount` euros by card, or '' when card payment is off or the amount is outside the link's limits.
   Stripe shows the reference with the payment, including the amount asked for, so a changed amount is easy to spot. */
window.okuCard = (ref, amount, lang, details) => {
  const cents = Math.round(amount * 100);
  if (!window.OKU_CARD_LINK || !(cents >= 100 && cents <= 1000000)) return '';
  const u = new URL(window.OKU_CARD_LINK);
  const safe = [ref, 'EUR' + (cents / 100).toFixed(2).replace('.', '-')].concat(details || []).join('_').replace(/[^A-Za-z0-9_-]+/g, '-');
  u.searchParams.set('prefilled_amount', cents);
  u.searchParams.set('client_reference_id', safe.slice(0, 200));
  u.searchParams.set('locale', lang === 'pt' ? 'pt-PT' : lang); // plain 'pt' shows Brazilian Portuguese
  u.searchParams.set('utm_content', ref); // Stripe adds utm codes to the return address
  u.searchParams.set('utm_term', lang);
  return u.href;
};

/* Back from Stripe (/?paid=card&utm_content=REF&utm_term=pt): turn it into the ?paid=REF address the thank-you box reads. */
(() => {
  const q = new URLSearchParams(location.search);
  if (q.get('paid') !== 'card') return;
  const ref = (q.get('utm_content') || '').replace(/[^A-Za-z0-9]/g, '') || 'card';
  if (q.get('utm_term') === 'pt' && !/\/pt[^/]*\.html$/.test(location.pathname)) location.replace('pt.html?paid=' + ref);
  else history.replaceState(null, '', location.pathname + '?paid=' + ref);
})();

/* Automatic emails after payment. The address is the Google script in Rita's account (scripts/booking-emails). It is public;
   it only emails a guest once Stripe or ifthenpay confirms the payment. */
window.OKU_MAIL_URL = 'https://script.google.com/macros/s/AKfycbwqX3scz8uogO1wEsMgOGsWcsqCPV1_dfSkFrSGSVtgS1C69qxvNbdpLQ6xfyv558TQ/exec';
window.okuMail = (a, order) => {
  if (!window.OKU_MAIL_URL || !order) return;
  try { // text/plain and no-cors: Google's scripts don't answer the browser's permission check
    fetch(window.OKU_MAIL_URL, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(Object.assign({ a }, order)) }).catch(() => {});
  } catch (e) {}
};
/* One secret per visit, so nobody else can change this guest's details. */
window.okuToken = (() => { try { return crypto.randomUUID(); } catch (e) { return Math.random().toString(36).slice(2) + Date.now().toString(36); } })();
/* Called when a pay button is pressed: remembers the order for the thank-you box and sends it. */
window.okuPayStart = order => {
  order.token = window.okuToken;
  try { localStorage.setItem('okuPay', JSON.stringify({ id: order.ref, email: order.gift && order.gift.toEmail || order.email, order })); } catch (e) {}
  window.okuMail('order', order);
};
window.okuEmailOk = v => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/.test(v);
