# Visit Window Calculator

Plan clinical trial visits around weekends, Turkish public holidays and site closures, and check actual visit dates against protocol windows. It is a single static web page: it runs in the browser, needs no installation or server, and sends no data anywhere.

**Live:** https://ardaguerel.github.io/visit-window-calculator/

![Screenshot](docs/screenshot.png)

## Why

Coordinators usually plan visits by hand from the protocol's Schedule of Assessments: count the days, check the calendar, move the visit if it falls on a weekend or a Bayram, and recheck everything when a cycle is delayed. This tool does that arithmetic and flags the problems.

## Features

- **Two ways to define a visit:** a protocol study day (e.g. *Day 29 ±3*) or an interval after another visit (e.g. *C2D1 = 21 days after C1D1 ±3*).
- **Chained cycles follow real dates:** once you enter the actual date of a visit, every visit counted from it moves with it, as in oncology cycles.
- **Study-day numbering:** *anchor = Day 1, no Day 0* (the usual convention) or *anchor = Day 0*.
- **Suggested date:** the nearest working day inside the window, skipping weekends, Turkish public holidays and your own site closures. On a tie, the earlier or later date is preferred, as set. Saturday can be marked as a working day.
- **Flags:**
  - the window contains no working day
  - the visit falls on a half day (arife, 28 October)
  - the actual date is out of window, with the number of days early or late
  - the date is in a year with no Bayram data loaded
- **Repeating visits:** generate e.g. C2D1…C8D1 every 21 days in one step.
- **Export:** CSV (semicolon-separated, opens directly in Excel with Turkish settings), calendar (.ics) and print. Enter the study and subject number as the label before the calendar export: events are recognised by label and visit, so exporting again after a change is meant to update them. How an import treats existing events depends on the calendar program. Events exported before this change are not recognised; delete them first.
- **Save and reopen schedules** as JSON files; the last schedule is kept in the browser.
- **Interface:** English and Turkish, light and dark mode.

## Use

Open the live page, or download the repository and open `index.html`. No build step.

1. Set the **anchor date** (randomisation, first dose or C1D1) and the day-numbering convention.
2. Load an example template or add visits. For each visit, choose what it is relative to and enter the day or interval and the window (− / +).
3. Enter actual dates as visits happen; later chained visits recalculate.
4. Add site closures (administrative leave, inventory days, PI absence) one date per line.

Do not enter patient names or other identifiers: the label field is for the study and subject number only.

## Holiday data

`js/holidays-tr.js` holds:

- **Fixed holidays:** set by Law No. 2429; applied to every year.
- **Ramazan and Kurban Bayramı:** taken from the Diyanet İşleri Başkanlığı *Dinî Günler* calendar. Currently loaded for **2025–2029**.

Dates outside the loaded years are still checked for weekends and fixed holidays, and the page warns that Bayram dates are missing. The dates come from `data/holidays-tr.csv` in [clinical-research-calendar](https://github.com/ardaguerel/clinical-research-calendar), which also holds the source of each year; its `sync_holidays.py` writes them here. Without it, add the year to `RELIGIOUS` and extend `COVERED`. Administrative leave (*idari izin*) is not a statutory holiday and is not included; add it as a site closure.

## Development

```
node --test
```

The date logic (`js/schedule.js`) is free of DOM code and covered by tests. They run on every push via GitHub Actions. Dates are handled as whole UTC days, so results do not depend on the user's time zone.

```
index.html          page
css/style.css       styles (light/dark, print)
js/holidays-tr.js   Turkish public holidays
js/schedule.js      window logic, CSV and ICS export
js/i18n.js          English and Turkish strings
js/templates.js     example schedules (synthetic)
js/app.js           page logic
tests/              node:test unit tests
```

## Disclaimer

A planning aid, not a validated computerised system, and not intended to hold trial records. Always confirm visit windows against the current approved protocol version. The example templates are synthetic and do not reproduce any real protocol.

## Licence

MIT © 2026 Arda Gürel
