/* Card payments with Stripe. Paste the Stripe payment link between the quotes to switch card payment on
   everywhere (stays, gift cards, SHE Xcape). Leave it empty and the card buttons stay hidden.
   The link is public, not a secret. Never put a Stripe secret key (sk_... or rk_...) in this repository. */
window.OKU_CARD_LINK = 'https://buy.stripe.com/8x200i9cbdxb6F97KK3ks00';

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
  try { // tell Rita in the WhatsApp message where to find this payment
    const o = JSON.parse(localStorage.getItem('okuPay') || '{}');
    if (o.id === ref && !/\(Stripe\)/.test(o.msg)) {
      o.msg += q.get('utm_term') === 'pt' ? '\nPago com cartão (Stripe)' : '\nPaid by card (Stripe)';
      localStorage.setItem('okuPay', JSON.stringify(o));
    }
  } catch (e) {}
  if (q.get('utm_term') === 'pt' && !/\/pt[^/]*\.html$/.test(location.pathname)) location.replace('pt.html?paid=' + ref);
  else history.replaceState(null, '', location.pathname + '?paid=' + ref);
})();
