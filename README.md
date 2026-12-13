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
