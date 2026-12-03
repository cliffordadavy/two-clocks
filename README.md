<p align="center">
  <img src="public/icons/icon-512.png" alt="Two Clocks logo" width="96" height="96">
</p>

<h1 align="center">Two Clocks</h1>

<p align="center">
  Know the time and day anywhere in the world, and never miss a meeting across time zones.
</p>

<p align="center">
  <a href="https://two-clocks-gamma.vercel.app"><strong>Open the app</strong></a>
  &nbsp;·&nbsp;
  <a href="#use-cases">Use cases</a>
  &nbsp;·&nbsp;
  <a href="#install-it-on-your-phone-or-computer">Install it</a>
  &nbsp;·&nbsp;
  <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center">
  <img src="docs/banner.png" alt="Two Clocks on a phone, converting 9:00 AM in Tokyo to London time, next to a list of saved appointments" width="100%">
</p>

## Why I built this

I work with people in different countries, and the hard part was never the meeting. It was the math. Is 9 AM in New York still today here, or already tomorrow? Did the clocks change this week? I didn't want to miss a meeting because I got the day wrong.

So I built Two Clocks. Pick any two places, type a date and time, and it tells you the time and the day on the other side. Then it puts the meeting into your own calendar, and lets you send it to the other people so they see it in their own time too.

It's free, it needs no account, and anyone can use it.

## What it does

- **Converts any place to any place.** Type a city or a country. Every country and territory is included, with more than 400 time zones, and daylight saving time is handled for you.
- **Shows the day, not just the hour.** You see when it's the next day or the day before, and how many hours ahead or behind, so the date never catches you out.
- **Shows whether it's a good time.** A 24-hour bar marks work hours, early or evening hours, and night, so you can see at a glance if 9 AM for you is 2 AM for them.
- **Shows the same moment in several places.** On a computer, one panel lines up the places you use most.
- **Saves appointments with notes.** Add a title, a length and notes such as the agenda or the call link.
- **Adds meetings to your calendar.** One tap adds it to Google Calendar, or downloads a calendar file for Apple Calendar or Outlook.
- **Shares meetings with a link.** Whoever opens the link sees the meeting in their own time zone, notes included, and can add it to their own calendar.
- **Installs like an app.** Put it on your phone's home screen or your computer. It keeps working offline.

## Use cases

**Working with a team or clients abroad.** Before you suggest "Tuesday at 9", check that it lands inside their work day and not in the middle of their night.

**Setting one meeting across three or four countries.** The computer view puts each place side by side, so you can find the hour that works for everyone.

**Telling everyone the right time.** Save the meeting and send the link. Each person sees it in their own time, so nobody has to convert anything or guess.

**Never missing a call.** Add the meeting to your own calendar in one tap, and your phone reminds you at the right local time.

**Travelling.** Plan calls back home while you're away, and see straight away when the call falls on the next day.

**Deadlines in another time zone.** "Due 5 PM New York time" becomes a clear time and day where you are.

**Family and friends overseas.** Find an hour for a video call that suits both sides.

**The weeks when the clocks change.** Countries switch to and from daylight saving on different dates. Two Clocks follows each country's own rules, so those weeks don't trip you up.

## Screenshots

<p align="center">
  <img src="docs/phone-convert.png" alt="Converting 9:00 AM in Tokyo to London, with the day and a 24-hour bar" width="30%">
  &nbsp;
  <img src="docs/phone-appointment.png" alt="Making a new appointment with notes" width="30%">
  &nbsp;
  <img src="docs/phone-appointments.png" alt="A list of saved appointments, each shown in your time and theirs" width="30%">
</p>

<p align="center">
  <img src="docs/desktop.png" alt="The computer view: the same moment in several places, with saved appointments" width="100%">
</p>

## How to use it

1. Open **[two-clocks-gamma.vercel.app](https://two-clocks-gamma.vercel.app)**.
2. In the first box, type the place the time is in. In the second, type where you want to know the time.
3. Pick the date and time. The answer shows right away, with the day.
4. Tap **Make it an appointment** to save it with notes.
5. Open the appointment to add it to your calendar, or to send its link to the other people.

The ⇄ button at the top swaps the two places.

## Install it on your phone or computer

- **iPhone or iPad (Safari):** tap the Share button, then **Add to Home Screen**.
- **Android (Chrome):** tap the menu, then **Install app** or **Add to Home screen**.
- **Computer (Chrome or Edge):** click the install icon in the address bar, or the **Install app** button in Two Clocks.

## Privacy

There are no accounts and no database. Your appointments stay on your own device. A shared link carries the meeting inside the link itself, so only the people you send it to can see it.

## Run it yourself

```
npm install
npm run dev        # local preview
npm test           # conversion, calendar file and share link checks
npm run build      # static site in dist/, ready for Vercel
```

Vercel detects Vite automatically: build command `npm run build`, output `dist`.

## Built with

[Luxon](https://moment.github.io/luxon/) for time zones and daylight saving, [ics](https://github.com/adamgibbons/ics) for calendar files, [Vite](https://vite.dev) and TypeScript, and the [Inter](https://rsms.me/inter/) font. All are open source (MIT and OFL).

## License

MIT © 2026 Clifford Davy. See [LICENSE](LICENSE).
