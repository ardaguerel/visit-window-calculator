# Visit Window Calculator

Plan clinical trial visits around weekends, Turkish public holidays and site closures, and check actual visit dates against protocol windows. It is a single static web page: it runs in the browser, needs no installation or server, and sends no data anywhere.

**Live:** https://ardaguerel.github.io/visit-window-calculator/

![Screenshot](docs/screenshot.png)

## Why

Coordinators usually plan visits by hand from the protocol's Schedule of Assessments: count the days, check the calendar, move the visit if it falls on a weekend or a Bayram, and recheck everything when a cycle is delayed. This tool does that arithmetic and flags the problems.

## Features

**Plan**

- **Two ways to define a visit:** a protocol study day (e.g. *Day 29 ±3*) or an interval after another visit (e.g. *C2D1 = 21 days after C1D1 ±3*), in days, weeks or calendar months.
- **Chained cycles follow real dates:** once you enter the actual date of a visit, every visit counted from it moves with it. Until then, later visits count from the target date or, if you choose so, from the suggested date.
- **Study-day numbering:** the start date is *Day 1, with no Day 0* (the usual convention) or *Day 0*.
- **Suggested date:** the nearest working day inside the window, skipping weekends, Turkish public holidays and your own site closures. Half days can be avoided when the window allows, and Saturday can be a working day.
- **Find a start date:** tries each working day as the start date and shows how many visits would move, fall on a half day or have no working day at all.
- **Quick entry:** paste a visit table from Excel (name, day, window), add repeating visits in one step, or start from an example.

**Follow**

- **Several participants on one schedule,** each with their own start date and visit dates.
- **Upcoming visits of all participants** for the next 2 to 26 weeks, with days that hold more than one visit and windows that closed without a date.
- **Timeline and month calendar** of windows, visits, holidays and closures.
- **Flags:** no working day in the window, half day, out of window (days early or late), window open or closed, date on a non-working day, date in the future, visit before the one it counts from, year without Bayram data.
- **Not done:** a missed visit is marked and leaves the counts and the calendar file.

**Share**

- **Calendar file (.ics)** for one or all participants, with an optional reminder.
- **CSV** (semicolon-separated, opens directly in Excel with Turkish settings) and a **print** layout (A4 landscape).
- **Save and reopen** as a JSON file; files from version 1 open too. The last schedule is kept in the browser.
- **Undo**, English and Turkish, and a light, dark or automatic appearance.

### Calendar events

Give each participant a study / participant number before the export. Events are recognised by this number and the visit, so importing a later file updates them. This was tried in Outlook in December 2026: a moved visit moved. Other calendar programs may add a second event instead. Reminders and the file for all participants have not been tried in Outlook yet. A visit that you delete or mark as not done stays in your calendar until you delete it there.

## Use

Open the live page, or download the repository and open `index.html`. No build step.

1. Enter the **study / participant number** and the **start date** (randomisation, first dose or C1D1).
2. Use an example, paste a table from Excel or add visits. For each visit, choose what it is counted from, then enter the study day or interval and the days allowed before and after.
3. Check the numbering of the start date and add the **days the site is closed**, one entry per line: `15.03.2027` or `15.03.2027 - 19.03.2027 inventory`. Lines that cannot be read are listed.
4. Enter the **date done** as visits happen; later chained visits recalculate.
5. Use **Add participant** for the next person on the same schedule.

Date fields follow the language of your browser (day or month first); the page writes the date it has read below each field.

Do not enter patient names or other identifiers: use the study and participant number only. The last schedule stays in the browser; on a shared computer, save it as a file and use *Delete my data from this browser*.

## Holiday data

`js/holidays-tr.js` holds:

- **Fixed holidays:** set by Law No. 2429; applied to every year.
- **Ramazan and Kurban Bayramı:** taken from the Diyanet İşleri Başkanlığı *Dinî Günler* calendar. Currently loaded for **2025–2029**.

Dates outside the loaded years are still checked for weekends and fixed holidays, and the page warns that Bayram dates are missing. The dates come from `data/holidays-tr.csv` in [clinical-research-calendar](https://github.com/ardaguerel/clinical-research-calendar), which also holds the source of each year; its `sync_holidays.py` writes them here. Without it, add the year to `RELIGIOUS` and extend `COVERED`. Administrative leave (*idari izin*) is not a statutory holiday and is not included; add it as a site closure.

## Development

```
node --test
```

The date logic (`js/schedule.js`) and the reader for saved data (`js/state.js`) are free of DOM code and covered by tests. They run on every push via GitHub Actions. Dates are handled as whole UTC days, so results do not depend on the user's time zone.

```
index.html          page
css/style.css       styles (light/dark, print)
js/holidays-tr.js   Turkish public holidays
js/schedule.js      window logic, CSV and ICS export
js/state.js         saved data: defaults, version 1 and 2 files
js/visuals.js       timeline and month calendar
js/i18n.js          English and Turkish strings
js/templates.js     example schedules (synthetic)
js/app.js           page logic
tests/              node:test unit tests
```

## Disclaimer

A planning aid, not a validated computerised system, and not intended to hold trial records. Always confirm visit windows against the current approved protocol version. The example templates are synthetic and do not reproduce any real protocol.

## Licence

MIT © 2026 Arda Gürel
