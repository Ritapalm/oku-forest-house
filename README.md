# ōku Forest House website

Plain HTML site (English `index.html`, Portuguese `pt.html`, images in `img/`). No build step.
Hosted free on GitHub Pages from the `main` branch.

## Calendar sync

`.github/workflows/sync-calendars.yml` runs every 10 minutes (and whenever `direct-bookings.json` changes):

1. Reads the Booking.com and Airbnb iCal export links from the repository secret `ICAL_FEEDS`.
   The links are private and never stored in the code.
2. Writes `availability.json`, which greys out booked nights on the website calendar.
3. Writes the feeds that Booking.com and Airbnb import, so a direct booking blocks those dates there too:
   - `cal/<room>-booking.ics` → paste into Booking.com (Rates & Availability → Sync calendars)
   - `cal/<room>-airbnb.ics` → paste into Airbnb (Calendar → Availability → Connect calendars → Import)

Room keys: `small-double`, `patio`, `loft`, `family-ensuite`, `studio`.

### ICAL_FEEDS secret format

```json
{"loft": {"booking": "https://ical.booking.com/...", "airbnb": "https://www.airbnb.com/calendar/ical/..."}}
```

### Adding a direct booking

Edit `direct-bookings.json` on GitHub and add a line:

```json
{ "room": "loft", "checkin": "2027-03-10", "checkout": "2027-03-14", "guest": "Name" }
```

The sync runs straight away. Booking.com and Airbnb re-read the feeds on their own schedule
(usually every few hours), so for a same-day booking also block the dates there by hand.

## Blog (Diaries of a Guest House)

Articles live in `scripts/blog/` as an English and a Portuguese file. After adding or editing one, run
`python3 scripts/build_pages.py`, which writes the pages in `blog/` and updates `sitemap.xml`.

## Card payments (Stripe)

`card.js` holds one public Stripe payment link ("Customers choose what to pay", EUR, redirect after payment to
`https://okuforesthouse.com/?paid=card`). The site adds the exact total and booking reference to it.
Empty link = card buttons hidden everywhere. Guests can edit the amount on Stripe's page, so compare the amount paid
with the `EUR...` part of the payment's client reference before confirming. Never commit a Stripe secret key.
`OKU_STRIPE_ALL = true` means one pay button, with MB WAY and Multibanco on Stripe too (both must be on in Stripe's payment methods).
`false` brings back the second button for MB WAY and Multibanco through ifthenpay.

## Emails after payment

`scripts/booking-emails/` is a copy of the Google Apps Script that runs in Rita's Google account, attached to a Google Sheet.
The site sends it the booking details when a pay button is pressed (`OKU_MAIL_URL` in `card.js`). Every 5 minutes, and when the
guest returns to the site, it checks Stripe and ifthenpay, then emails the guest (gift letter for gift cards) and Rita.
If the amount paid is different, only Rita is told. Keys are Script properties in Google (`STRIPE_KEY` read-only, `IFTHENPAY_KEY`), never here.
