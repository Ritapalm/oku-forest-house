#!/usr/bin/env python3
"""Hourly calendar sync for the ōku website.

Reads the private iCal links (Booking.com, Airbnb) from the ICAL_FEEDS
secret, merges them with direct-bookings.json and blocked-dates.json (dates closed
from the rates calendar), leaves open the dates in open-dates.json (dates opened
on the website although Booking.com has them closed), and writes:

  availability.json            booked nights per room, read by the website calendar
  cal/<room>-booking.ics       feed to import into Booking.com (direct + Airbnb stays)
  cal/<room>-airbnb.ics        feed to import into Airbnb (direct + Booking.com stays)

ICAL_FEEDS is JSON like {"loft": {"booking": "https://...", "airbnb": "https://..."}}.
The links themselves are never written to the repository.
"""
import datetime as dt
import json
import os
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
ROOMS = {
    "small-double": "Small Double Room",
    "patio": "Deluxe Double or Twin with Patio",
    "loft": "Superior En-Suite Loft",
    "family-ensuite": "Deluxe Family En-Suite with Forest Views",
    "studio": "Family 2-Room En-Suite Studio, Loft",
}
SOURCES = ("booking", "airbnb")
# Special rule: studio and loft en-suite block each other
LINKED = {"studio": "loft", "loft": "studio"}
# Booking.com labels a real stay and a closed period the same way. No guest stay is
# this long, so only longer periods may be opened on the website.
MIN_CLOSURE_NIGHTS = 28
CACHE = ROOT / "data" / "feed-cache.json"
TODAY = dt.date.today()


def parse_date(value):
    m = re.match(r"(\d{4})(\d{2})(\d{2})", value.strip())
    return dt.date(int(m[1]), int(m[2]), int(m[3])) if m else None


def parse_ics(text):
    """Return a list of (start, end) dates, end exclusive (check-out day)."""
    text = re.sub(r"\r?\n[ \t]", "", text)  # unfold long lines
    out, cur = [], None
    for line in text.splitlines():
        if line == "BEGIN:VEVENT":
            cur = {}
        elif line == "END:VEVENT" and cur is not None:
            s, e = cur.get("DTSTART"), cur.get("DTEND")
            if s:
                e = e if e and e > s else s + dt.timedelta(days=1)
                out.append((s, e, cur.get("SUMMARY","")))
            cur = None
        elif cur is not None and ":" in line:
            key, val = line.split(":", 1)
            name = key.split(";", 1)[0].upper()
            if name in ("DTSTART", "DTEND"):
                cur[name] = parse_date(val)
            if name == "SUMMARY":
                cur[name] = val
    return out


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "oku-calendar-sync/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def merge(ranges):
    ranges = sorted((r[0], r[1]) for r in ranges if r[1] > TODAY)
    out = []
    for s, e in ranges:
        if out and s <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], e))
        else:
            out.append((s, e))
    return out


def subtract(ranges, holes):
    """Remove the nights in holes from ranges."""
    out = [(r[0], r[1]) for r in ranges]
    for hs, he, *_ in holes:
        out = [p for s, e in out for p in ((s, min(e, hs)), (max(s, he), e)) if p[0] < p[1]]
    return out


def is_block(summary):
    """True when a feed entry is a closure (or, on Booking.com, possibly a stay)."""
    return any(w in summary.lower() for w in ("closed", "block", "not available", "unavailable", "closure"))


def opened_nights(opens, room, feed_room, closed_now, stays):
    """Nights where `room` is open on the website although `feed_room` is closed elsewhere.

    An opening counts only while Booking.com still shows the whole closed period it was
    made for. If part of that period reopens there, guests can book it, so a night that
    closes again may be a real stay: the opening then stops and the room follows Booking.com.
    """
    out = []
    for o in opens:
        if o.get("room") != room:
            continue
        for c in o.get("closures", []):
            if c.get("room") != feed_room:
                continue
            start, end = dt.date.fromisoformat(c["from"]), dt.date.fromisoformat(c["to"])
            if (end - start).days < MIN_CLOSURE_NIGHTS or subtract([(max(start, TODAY), end)], closed_now):
                continue
            out.append((dt.date.fromisoformat(o["from"]), dt.date.fromisoformat(o["to"])))
    return subtract(out, stays)


def hide(ranges, opened):
    """Take opened nights out of the closures in ranges; named stays are kept."""
    keep = [r for r in ranges if not is_block(r[2] if len(r) > 2 else "")]
    for r in ranges:
        if r not in keep:
            keep += [(s, e, r[2]) for s, e in subtract([r], opened)]
    return keep


def ics(room, events, label):
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//oku forest house//calendar sync//EN",
             "CALSCALE:GREGORIAN", "METHOD:PUBLISH", f"X-WR-CALNAME:oku {ROOMS[room]} ({label})"]
    for s, e in events:
        lines += ["BEGIN:VEVENT", f"UID:{room}-{s:%Y%m%d}-{e:%Y%m%d}@okuforesthouse.com",
                  f"DTSTAMP:{s:%Y%m%d}T000000Z", f"DTSTART;VALUE=DATE:{s:%Y%m%d}", f"DTEND;VALUE=DATE:{e:%Y%m%d}",
                  "SUMMARY:Not available", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


def main():
    feeds = json.loads(os.environ.get("ICAL_FEEDS") or "{}")
    cache = json.loads(CACHE.read_text()) if CACHE.exists() else {}
    got = {}  # (room, source) -> ranges
    failed = 0
    for room in ROOMS:
        for src in SOURCES:
            url = (feeds.get(room) or {}).get(src)
            key = f"{room}/{src}"
            if not url:
                continue
            try:
                got[(room, src)] = parse_ics(fetch(url))
                cache[key] = [[f"{r[0]}", f"{r[1]}", r[2] if len(r)>2 else ""] for r in got[(room, src)]]
            except Exception as exc:  # keep the last good copy if a site is down
                failed += 1
                print(f"warning: could not read {key}: {type(exc).__name__}", file=sys.stderr)
                got[(room, src)] = [(dt.date.fromisoformat(c[0]), dt.date.fromisoformat(c[1]), c[2] if len(c)>2 else "") for c in cache.get(key, [])]

    direct_file = ROOT / "direct-bookings.json"
    direct = json.loads(direct_file.read_text()).get("bookings", []) if direct_file.exists() else []
    direct_by_room = {r: [] for r in ROOMS}
    for b in direct:
        if b.get("room") in ROOMS:
            direct_by_room[b["room"]].append((dt.date.fromisoformat(b["checkin"]), dt.date.fromisoformat(b["checkout"])))

    block_file = ROOT / "blocked-dates.json"
    blocks = json.loads(block_file.read_text()).get("blocks", []) if block_file.exists() else []
    block_by_room = {r: [] for r in ROOMS}
    for b in blocks:
        if b.get("room") in ROOMS:
            block_by_room[b["room"]].append((dt.date.fromisoformat(b["from"]), dt.date.fromisoformat(b["to"])))
    for r in list(ROOMS):  # a block on our own calendar is a stay the other sites must not sell
        direct_by_room[r] = direct_by_room[r] + block_by_room[r]

    open_file = ROOT / "open-dates.json"
    opens = json.loads(open_file.read_text()).get("opens", []) if open_file.exists() else []
    booked_file = ROOT / "booked-dates.json"
    booked = json.loads(booked_file.read_text()).get("bookings", []) if booked_file.exists() else []
    stays = {r: [(dt.date.fromisoformat(b["checkin"]), dt.date.fromisoformat(b["checkout"])) for b in booked if b.get("room") == r] for r in ROOMS}
    # Booking.com leaves nights we send it out of its own feed. Nights sent for a stay, a
    # block or Airbnb therefore don't count as reopened there. Closures passed on from the
    # linked room are not counted, so that a real reopening is never missed.
    sent = {}
    for r in ROOMS:
        pair = [r] + ([LINKED[r]] if r in LINKED else [])
        sent[r] = [n for x in pair for n in direct_by_room[x] + got.get((x, "airbnb"), [])]

    def seen(room, feed_room):
        """The (booking, airbnb) feeds of feed_room, without the nights opened for room."""
        b, a = got.get((feed_room, "booking"), []), got.get((feed_room, "airbnb"), [])
        op = opened_nights(opens, room, feed_room, b + sent[feed_room], stays[feed_room])
        return hide(b, op), hide(a, op)

    avail = {"updated": "", "rooms": {}, "status": {}, "source": {}}
    (ROOT / "cal").mkdir(exist_ok=True)
    for room in ROOMS:
        bk, ab, dr = got.get((room, "booking"), []), got.get((room, "airbnb"), []), direct_by_room[room]
        other = LINKED.get(room)
        obk = got.get((other, "booking"), []) if other else []
        oab = got.get((other, "airbnb"), []) if other else []
        odr = direct_by_room[other] if other else []
        linked = obk + oab + odr
        # what the website shows; the feeds for Booking.com and Airbnb below keep every closure
        web_bk, web_ab = seen(room, room)
        web_linked = sum(seen(room, other), []) + odr if other else []
        avail["rooms"][room] = [[f"{s}", f"{e}"] for s, e in merge(web_bk + web_ab + dr + web_linked)]
        st, src = {}, {}
        for tag, rr in (("booking", web_bk), ("airbnb", web_ab), ("linked", web_linked)):
            for r in rr:
                d = r[0]
                while d < r[1]:
                    src.setdefault(f"{d}", tag); d += dt.timedelta(days=1)
        for r in web_bk + web_ab + web_linked:
            summ = (r[2] if len(r) > 2 else "").lower()
            kind = "blocked" if is_block(summ) else "booked"
            d = r[0]
            while d < r[1]:
                if st.get(f"{d}") != "booked": st[f"{d}"] = kind
                d += dt.timedelta(days=1)
        for b in booked:
            if b.get("room") == room or LINKED.get(room) == b.get("room"):
                d = dt.date.fromisoformat(b["checkin"])
                while d < dt.date.fromisoformat(b["checkout"]):
                    st[f"{d}"] = "booked"; src[f"{d}"] = "booking"; d += dt.timedelta(days=1)
        own_blocks = set()
        for s0, e0 in block_by_room[room]:
            d = s0
            while d < e0:
                own_blocks.add(f"{d}"); d += dt.timedelta(days=1)
        for s0, e0 in dr:
            d = s0
            while d < e0:
                k = f"{d}"
                if k in own_blocks:
                    if st.get(k) != "booked": st[k] = "blocked"; src[k] = "website"
                else:
                    st[k] = "booked"; src[k] = "website"
                d += dt.timedelta(days=1)
        avail["status"][room] = st
        avail["source"][room] = src
        # Booking.com drops a night from its own feed once we send that night back to it.
        # If it already closed this room itself, sending the linked room's Booking.com
        # closure made both rooms open and close in turns, so leave those nights out.
        to_booking = dr + ab + oab + odr + subtract(obk, bk)
        (ROOT / "cal" / f"{room}-booking.ics").write_text(ics(room, merge(to_booking), "for Booking.com"), newline="")
        (ROOT / "cal" / f"{room}-airbnb.ics").write_text(ics(room, merge(dr + bk + linked), "for Airbnb"), newline="")

    old_file = ROOT / "availability.json"
    old = json.loads(old_file.read_text()) if old_file.exists() else {}
    if old.get("rooms") == avail["rooms"] and old.get("updated"):
        avail["updated"] = old["updated"]  # nothing changed: avoid an hourly commit
    else:
        avail["updated"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    old_file.write_text(json.dumps(avail, indent=1) + "\n")
    CACHE.parent.mkdir(exist_ok=True)
    CACHE.write_text(json.dumps(cache, indent=1, sort_keys=True) + "\n")
    print(f"synced {len(got)} feeds, {failed} failed, {len(direct)} direct bookings, {len(blocks)} blocks")


if __name__ == "__main__":
    main()
