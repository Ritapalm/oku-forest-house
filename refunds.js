/* Refunds for direct stays: rooms and the whole house. Gift cards and SHE Xcape have their own terms.
   The normal price is non-refundable. A guest can tick ONE option to make it refundable for a little more.
   plus: added to the accommodation price, never to extras (0.15 = 15%). days: full refund until this many days before arrival.
   Change the numbers here and every page, the booking box, the payment and the confirmation email follow. */
window.OKU_REFUND = [
  { id: 'R30', plus: 0.15, days: 30 },
  { id: 'R14', plus: 0.30, days: 14 }
];

window.okuRefund = (() => {
  const pt = document.documentElement.lang.slice(0, 2) === 'pt', L = (en, por) => pt ? por : en;
  const date = d => d.toLocaleDateString(pt ? 'pt-PT' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const until = (arrival, o) => new Date(arrival.getFullYear(), arrival.getMonth(), arrival.getDate() - o.days);
  /* Options still possible for this arrival: the last day to cancel can't be in the past. */
  const options = arrival => { const t = new Date(), today = new Date(t.getFullYear(), t.getMonth(), t.getDate()); return window.OKU_REFUND.filter(o => until(arrival, o) >= today); };
  const pick = (arrival, id) => options(arrival).filter(o => o.id === id)[0] || null;
  const fee = (o, stay) => o && stay != null ? Math.round(stay * o.plus) : 0;
  const pct = o => Math.round(o.plus * 100) + '%';

  const NON = L('Non-refundable', 'Não reembolsável');
  const line = (arrival, o) => o
    ? L(`Refundable: full refund if you cancel by ${date(until(arrival, o))}. No refund after that.`, `Reembolsável: reembolso total se cancelar até ${date(until(arrival, o))}. Depois dessa data não há reembolso.`)
    : L('Non-refundable: no refund if you cancel.', 'Não reembolsável: se cancelar, não há reembolso.');
  const US = L('If we have to cancel, you get a full refund.', 'Se formos nós a cancelar, recebe o reembolso total.');
  const EXTRA = L('Extras you haven’t used are refunded.', 'Os extras não utilizados são reembolsados.');
  const HOW = L('To cancel, message us on WhatsApp at +351 939 057 999 or reply to your confirmation email. The day we receive your message is the day that counts. We refund the payment method you used, and banks usually take 5 to 10 working days to show it.',
    'Para cancelar, envie-nos uma mensagem pelo WhatsApp para +351 939 057 999 ou responda ao email de confirmação. Conta o dia em que recebemos a sua mensagem. O reembolso é feito para o meio de pagamento que utilizou e os bancos demoram normalmente 5 a 10 dias úteis a mostrá-lo.');
  const EU = L('Stays are booked for specific dates, so the EU 14-day right to change your mind doesn’t apply. Your other legal rights as a consumer stay the same.', 'As estadias são reservadas para datas específicas, por isso não se aplica o direito de livre resolução de 14 dias. Os seus restantes direitos legais como consumidor mantêm-se.');

  /* The tick boxes. `stay` is the accommodation price, `eur` writes an amount. */
  const boxes = (arrival, stay, id, eur) => options(arrival).map(o => `<label class="refo"><input type="checkbox" data-refund="${o.id}"${o.id === id ? ' checked' : ''}><span>${L('Refundable until', 'Reembolsável até')} ${date(until(arrival, o))}<small>${o.days} ${L('days before arrival', 'dias antes da chegada')}</small></span><b>+${eur(fee(o, stay))}</b></label>`).join('');
  document.head.insertAdjacentHTML('beforeend', '<style>.cartref{margin:14px 0 18px;padding:14px 18px;border-radius:14px;background:rgba(255,255,255,.5);border-left:4px solid var(--olive);font-size:15px;line-height:1.45}.cartref>b{color:var(--head)}.cartref p{margin:4px 0 0}.refo{display:flex;align-items:center;gap:12px;margin-top:8px;min-height:44px;cursor:pointer;font-size:15px;line-height:1.35}.refo input{flex:none;width:22px;height:22px;margin:0;accent-color:var(--olive);cursor:pointer}.refo span{flex:1}.refo small{display:block;font-size:13px;color:var(--mute)}.refo b{white-space:nowrap}.cartref details{margin-top:6px}.cartref summary{cursor:pointer;font-weight:700;color:var(--olive);padding:6px 0}#refrows li span{max-width:60%}.refnotes p{margin:0 0 14px}</style>');
  const rows = [[L('Our normal price', 'O nosso preço normal'), L('non-refundable', 'não reembolsável')]].concat(window.OKU_REFUND.map(o =>
    [L(`Refundable until ${o.days} days before arrival`, `Reembolsável até ${o.days} dias antes da chegada`), L(`${pct(o)} more on the accommodation`, `mais ${pct(o)} no alojamento`)]));
  const notes = [L('Tick the option you prefer when you book. It applies to every room and to the whole house. ', 'Escolha a opção que prefere ao reservar. Aplica-se a todos os quartos e à casa inteira. ') + EXTRA + ' ' + US, HOW, EU];
  return {
    NON, pick, fee, boxes, line,
    code: o => o ? o.id : 'NR', // goes into the payment reference
    label: L('If you cancel', 'Se cancelar'),
    option: (arrival, o) => o ? L('Refundable until ', 'Reembolsável até ') + date(until(arrival, o)) : NON,
    email: (arrival, o) => [line(arrival, o), EXTRA + ' ' + US, HOW].join('\n'), // the website adds this to the booking details, so it is in the confirmation email
    rows: () => rows.map(r => `<li><b>${r[0]}</b><span>${r[1]}</span></li>`).join(''),
    notes: () => notes.map(t => `<p>${t}</p>`).join('')
  };
})();
