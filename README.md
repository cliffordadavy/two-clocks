# Two Clocks

A small installable web app (PWA) for working across time zones anywhere in the world.

- Pick any two places by typing a city or country, plus a date and time; see the time and day in the other place (or swap to go the other way).
- Shows "next day", how many hours ahead, and a 24-hour bar so you can see if it lands in work hours.
- On a computer, shows the same moment across the places you use most.
- Save appointments with notes. Each one can go to Google Calendar, download as a calendar file (.ics) for Apple Calendar or Outlook, or be shared as a link. Whoever opens the link sees it in their own time zone, with the notes.
- Installs on phone and computer and works offline.

No accounts, no database. Appointments stay on the device; a shared link carries the meeting inside the link itself.

Built with [Luxon](https://moment.github.io/luxon/) (time zones and daylight saving), [ics](https://github.com/adamgibbons/ics) (calendar files), [Vite](https://vite.dev) and [Inter](https://rsms.me/inter/). All open source (MIT / OFL).

## Run it

```
npm install
npm run dev        # local preview
npm test           # conversion, calendar file and share link checks
npm run build      # static site in dist/, ready for Vercel
```

Vercel detects Vite automatically: build command `npm run build`, output `dist`.

## License

MIT © 2026 Clifford Davy. See [LICENSE](LICENSE).
