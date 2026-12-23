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
};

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
