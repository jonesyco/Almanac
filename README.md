# Almanac

A full-year calendar that lives on your desktop as an interactive wallpaper.

![Almanac in the Glass style: the whole year in twelve month rows, with the today panel on the right](Almanac.png)

Almanac lays out the whole year on one screen, one row per month with days lined up by weekday. It was built for a 49" 5120×1440 ultrawide but works on any wide display. It sits behind your desktop icons like a normal wallpaper, but you can still click it, open a day, tick off tasks, write in a journal and plan events.

## Features

- **Whole year at a glance.** 12 month rows, past days dimmed, today highlighted.
- **Events**
  - Drag across days to create one. Events can span several days and cross month or year boundaries.
  - Pick one of eight colours, or any colour from the colour picker.
  - Overlapping events stack, with a "+n" badge when a day runs out of room.
  - Events can repeat weekly, every 2 weeks, monthly or yearly, with an optional end date and a "Friday before if it lands on a weekend" rule for paydays.
  - Single dates of a series can be skipped.
- **Tasks**
  - A checklist for each day.
  - Unfinished tasks from earlier days show as **Carried over** until they're done.
- **Journal.** A rich-text entry for each day, saved automatically as you type.
- **Today panel.** An always-visible strip with:
  - today's date, the time, and how far through the year you are
  - weather and moon phase
  - today's tasks
  - the number of carried-over tasks
  - upcoming events
  - a journal preview
- **Day panel.** Double-click any day to open its events, tasks, journal and an optional horoscope in a panel that slides in from the right.
- **Three styles:**
  - **Glass:** dark, with a tint that follows the time of day.
  - **Paper:** warm and minimal.
  - **Heatmap:** days shaded by how much is on them.
- **See-through.** A Transparency slider in the options shows your Windows desktop picture behind the calendar, while dates and events stay solid. Still pictures only, not animated wallpapers from other apps.
- **Light on the GPU.** Nothing animates continuously, so it can run all day.

## Requirements

- **Windows 10 or 11** for wallpaper mode. On macOS and Linux it runs as a normal window.
- **Node.js 20 or newer**, with npm, only to run from source or build the installer.

## Installing on Windows

Run `Almanac-Setup-<version>.exe`. It installs for the current user only (no admin prompt), into `%LOCALAPPDATA%\Programs\Almanac` by default. It adds Start menu and desktop shortcuts and starts Almanac when it finishes. Uninstall it from **Settings → Apps**. Your data in `%APPDATA%\Almanac\` stays when you uninstall.

The installer isn't code-signed, so SmartScreen may warn the first time. Click **More info → Run anyway**.

To put your API keys in an installed copy, place `config.json` in `%APPDATA%\Almanac\` (see [Weather and horoscope](#weather-and-horoscope-optional)).

### Building the installer

```powershell
npm install
npm run dist
```

This writes `out\Almanac-Setup-<version>.exe`. The project-folder `config.json` is never packaged, so your keys don't end up in the installer.

## Running from source

```bash
git clone <repo-url> Almanac
cd Almanac
npm install
npm start
```

On Windows, Almanac starts in wallpaper mode on your primary monitor and adds an icon to the system tray.

### Weather and horoscope (optional)

Both features call outside services and need your own API keys:

1. Copy `config.example.json` to `config.json`.
2. Add your keys:
   ```json
   {
     "visualCrossingKey": "your-visual-crossing-key",
     "apiNinjasKey": "your-api-ninjas-key"
   }
   ```
   - Weather and moon phase: a free key from [Visual Crossing](https://www.visualcrossing.com/weather-api).
   - Horoscope: a free key from [API Ninjas](https://api-ninjas.com/register) (no credit card). The free plan is for personal use, allows 3,000 calls a month and only gives today's reading, so Almanac fetches it once a day and keeps it with that day.
3. Restart Almanac.

Almanac reads `config.json` from `%APPDATA%\Almanac\` first, then (when running from source) from the project folder. `config.json` is git-ignored. The keys are only used by the Electron main process and are never exposed to the page. Without keys, the weather and horoscope options are simply turned off.

## Using it

### Mouse

| Action | What it does |
|---|---|
| Double-click a day | Open the day panel |
| Drag across days | Create an event for that range |
| Double-click an event bar | Edit that event |
| ‹ › in the top-left corner (or ← →) | Previous / next year |
| Hover the **options** tab at the bottom of the today panel | Settings (style, transparency, today panel, weather, full moons, ZIP code, sounds, horoscope) |

### Wallpaper mode and edit mode

In wallpaper mode the calendar sits behind your desktop icons, so you'll see it when you minimize your windows (Win+D). Mouse moves, clicks, drags and scrolling over the desktop are passed through to the calendar.

Windows doesn't send keystrokes to the desktop, so when you need to type (you open a day or click a text box), Almanac switches to **edit mode**: the calendar comes to the front with keyboard focus. Press **Esc**, close the day panel, or click another app, and it goes back behind your icons.

Tip: Explorer also receives your clicks, so double-clicking where a desktop icon sits will open that icon too. Hiding desktop icons (right-click the desktop → **View** → **Show desktop icons**) gives the calendar the whole desktop.

### Tray menu

Right-click the Almanac tray icon for:

- **Edit calendar:** bring it to the front.
- **Wallpaper mode:** switch between wallpaper and a normal window.
- **Display:** choose which monitor it covers.
- **Start with Windows**
- **Reload** and **Developer tools**
- **Quit Almanac**

## Where your data lives

Tasks, journal entries, events and settings are stored locally in the app's IndexedDB, under `%APPDATA%\Almanac\`. Window preferences (wallpaper mode, display) are in `%APPDATA%\Almanac\prefs.json`. Nothing is sent anywhere except the weather and horoscope requests described above.

## Project layout

```
main.js             Electron main process: window, wallpaper/edit mode, tray, API calls
wallpaper.js        Windows-only: attaches the window behind the desktop icons, forwards mouse input
desktop-picture.js  Windows-only: finds the desktop picture for the see-through calendar
preload.js          The small API the page can use (weather, horoscope, edit-mode requests)
config.example.json Template for API keys
web/
  index.html        Page structure
  css/styles.css    All styles; each style is a block of CSS variables
  scripts/app.js    Calendar, today panel, day panel, tasks, journal, settings
  scripts/backdrop.js Draws the desktop picture and fades the page background
  scripts/events.js Events, recurrence, event bars, drag-to-create
  fonts/, images/, sounds/
```

### How the wallpaper works

[`wallpaper.js`](wallpaper.js) uses [koffi](https://koffi.dev/) to call the Windows API directly:

1. It sends Explorer's `Progman` window message `0x052C`, which splits the desktop into an icon layer and a wallpaper layer.
2. It places the Almanac window between the two. On Windows 11 24H2 and later this is inside `Progman`, below `SHELLDLL_DefView`; on older builds it is the wallpaper `WorkerW` window.
3. A low-level mouse hook watches the pointer. When the desktop itself is under the pointer (not another app), the event is replayed into the page with `webContents.sendInputEvent`. No events are swallowed, so Explorer keeps working normally.

Almanac re-attaches itself after display changes, after waking from sleep, and if Explorer restarts.

## Development

Run it as an ordinary window instead of a wallpaper (handy with DevTools open):

```powershell
$env:ALMANAC_NO_WALLPAPER = 1; npm start
```

```bash
ALMANAC_NO_WALLPAPER=1 npm start
```

The page uses a strict Content Security Policy (no inline scripts, no remote resources), so new code must live in `web/scripts/` and be attached with `addEventListener`.

## Credits

- [Electron](https://www.electronjs.org/)
- [Quill](https://quilljs.com/) (journal editor) and its image-resize module
- [localForage](https://localforage.github.io/localForage/) (storage)
- [koffi](https://koffi.dev/) (Windows API access)
- Fonts: [Inter](https://rsms.me/inter/) and [Zilla Slab](https://github.com/mozilla/zilla-slab), both under the SIL Open Font License (see `web/fonts/`)
- Weather data: [Visual Crossing](https://www.visualcrossing.com/)
- Horoscopes: [API Ninjas](https://api-ninjas.com/api/horoscope)
