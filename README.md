<div align="center">

<img src="assets/icon-512.png" width="96" alt="Rootlet logo">

**English** · [Français](README.fr.md)

# Rootlet · free, offline family tree software

**MyHeritage's family tree, but free, with no account and no 250-person limit.**
Clearer than Ahnenblatt, simpler than Ancestris or Gramps. Available for Windows, macOS and Linux.

[**⬇ Download Rootlet**](../../releases/latest) · [Languages](#available-in-7-languages) · [Features](#features) · [Comparison](#rootlet-vs-other-genealogy-software) · [Map](#family-map) · [Printing](#printable-family-tree-charts) · [Support](#support-rootlet) · [Français](README.fr.md)

[![Support Rootlet on Ko-fi](https://img.shields.io/badge/Ko--fi-Buy%20me%20a%20coffee-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/josiolamenace)

![Rootlet interactive family tree: family view across several generations](docs/en/family-view.png)

</div>

Rootlet is **free genealogy software** that you install on your computer, like any real desktop program. You build your family history in an **interactive family tree** inspired by MyHeritage's "My tree". You **import your GEDCOM file** from MyHeritage, Geneanet, Ancestry, Heredis, Ahnenblatt, Ancestris or Gramps. You **print modern family tree charts** over as many generations as you like. Everything stays **on your computer**: no subscription, no account, no ads, and no data sent over the Internet.

## Available in 7 languages

| | | | |
|---|---|---|---|
| 🇬🇧 **English** | 🇫🇷 **Français** | 🇪🇸 **Español** | 🇩🇪 **Deutsch** |
| 🇮🇹 **Italiano** | 🇵🇹 **Português** | 🇵🇱 **Polski** | |

Rootlet opens in the language of your computer or phone, and falls back to English. You can switch at any time with the flag button at the top right, on the welcome screen or in Settings. Dates, month names, relationship names (second cousin once removed, Urgroßvater, prima segunda…) and printed charts follow the chosen language. The Windows installer is translated too.

## Download and install

| System | File to download | Installation |
|---|---|---|
| **Windows 10 / 11** | `Rootlet_x.y.z_x64-setup.exe` | Double-click the installer, no administrator rights needed. A `.msi` file is also available. |
| **macOS 10.15 and later** (Intel and Apple Silicon) | `Rootlet_x.y.z_universal.dmg` | Open the `.dmg` and drag Rootlet into Applications. |
| **Linux** | `.AppImage`, `.deb` or `.rpm` | `.deb` for Ubuntu and Debian, `.rpm` for Fedora, or run the AppImage directly. |
| **No installation** | `Rootlet.html` | A single file to open in your browser, handy on a computer where you can't install anything. |

👉 All files are on the **[Latest release](../../releases/latest)** page.

> The installers are not digitally signed yet. Windows may show "Windows protected your PC": click **More info**, then **Run anyway**. On macOS, **right-click Rootlet → Open** the first time, or go to System Settings → Privacy & Security → **Open Anyway**.

## Updates

Rootlet asks once whether it may look for a new version each time it opens. The ☰ menu has an **Updates** box: your version, a refresh button, and an **Update** button when a new version is out. On Windows, macOS and the Linux AppImage the update downloads, installs and restarts Rootlet; updates are signed, so only versions published by the project are installed. The only request made is to GitHub, to read the number of the latest version.

## Your trees are files, on your computer

- Each tree is **saved automatically** in `Documents/Rootlet/Trees` (or `Arbres` for libraries created by earlier versions) as a `.rootlet` file that also contains the photos.
- You can **copy these files** to a USB stick, an external drive, OneDrive, Dropbox or Google Drive. Double-clicking a `.rootlet` or `.ged` file opens it in Rootlet.
- A deleted tree is not erased: it is moved to `Documents/Rootlet/Trash`.
- Rootlet also opens **GEDCOM** files, the standard genealogy format, and exports to it too, so you are never locked into one program.

## Features

### Interactive family tree
- **Family view**: ancestors, siblings, aunts and uncles, cousins, spouses and descendants around one person, with **as many generations as you want** (1 to 20, or all of them).
- **Pedigree view** (horizontal ancestor chart) over **30 generations or more**.
- **Descendant view** from any ancestor.
- **Fan chart** from 2 to 12 generations, as a half or full circle, colored by branch.
- **List** of everyone in the tree, with sorting, filters and instant search.
- Smooth navigation (pan, zoom, animations), **dark mode**, keyboard shortcuts, and **fast even with 20,000 people**.

### Person profiles and quick entry
- **"+" buttons** on every card to add a father, mother, brother, sister, spouse, son or daughter.
- **More than 40 event types**: birth, baptism, marriage, death, burial, occupation, residence, census, military service and more.
- **Approximate dates** (about, before, after, between… and…) and places with autocomplete.
- Photos, biography, research notes and sources (records, registers, archives).
- Adoptions, blended families, half-siblings, divorces and remarriages.
- Unlimited **undo / redo**.

### Tools for genealogists
- **Consistency checker**: birth after death, parent too young, a person who would be their own ancestor… (21 checks).
- **Missing facts** in the direct line, **duplicate detection and merging**.
- **Relationship calculator**: second cousin, great-uncle, brother-in-law and so on.
- **Statistics**: most common surnames and places, births per decade, average age.

### Verified sources, also for AI agents
- Each fact can cite its sources, with their quality (direct evidence, indirect evidence, questionable, unreliable).
- A fact checked against its source gets a discreet mark: **validated by you**, or **verified by AI** when an AI agent (Claude, ChatGPT, Gemini, Grok…) checked it. You can validate AI-verified facts in one click from Tools → Verified sources.
- The mark travels in GEDCOM files. Every GEDCOM exported by Rootlet describes the convention in its header, so any AI agent you give the file to knows how to mark the facts it checks. When the file comes back, Rootlet shows them as verified.
- Safeguards: a mark without a cited source is ignored, and a fact changed after its verification goes back to *to re-check*.
- The convention is open and documented: [GEDCOM verification convention](https://rootlet-dev.github.io/Rootlet/spec/verified/).

## Family map

The **Map** view shows where your family lived on an **OpenStreetMap** background, like MyHeritage's FamilyMap, with more filters:

- **Events**: births, marriages, deaths, or other facts (residence, occupation…), plus a date range.
- **People shown**: direct line only (the person and their ancestors, without siblings, aunts or uncles), direct line and descendants (with children and grandchildren), extended family or the whole tree, over the number of generations you choose.
- Clustered **pins** with the number of events, a **heatmap**, or both.
- **Migrations**: a curve links each parent's birthplace to their child's.
- **Clean**, **street** or **satellite** background, and a list of places by country. Clicking a place shows who was born, married or died there.
- Places are **located automatically** (OpenStreetMap Nominatim) and saved in the tree. A misplaced location is fixed by searching for it or clicking on the map. Coordinates are imported and exported in GEDCOM (`MAP` / `LATI` / `LONG`).
- **Printable map** in A4 or A3, in clean or satellite style, as PDF, high-resolution PNG or SVG. In the clean style the SVG is fully editable in Illustrator, Figma or Inkscape: water, rivers, borders, roads and names are vector shapes in named layers, so you can change every colour, with a title and legend.

The map background and place lookup need an Internet connection. Everything else in Rootlet works offline.

| Map view | Printable map, clean style |
|---|---|
| ![Family map with pins, heatmap and migrations](docs/en/map-view.png) | ![Printable map of family places, clean style](docs/en/family-map.jpg) |

## Printable family tree charts

Rootlet creates **printable family trees in a modern, clean style**, ready for a poster, a family book or a cousins' reunion. Export them as **PDF, high-resolution PNG or SVG** (vector, for the print shop).

| Chart | Use |
|---|---|
| **Ancestor chart** (vertical or horizontal) | All of a person's ancestors, up to 20 generations |
| **Descendant chart** (vertical or horizontal) | An ancestor's descendants, with spouses |
| **Hourglass chart** | Ancestors above, descendants below |
| **Sunburst chart** | Descendants arranged in rings, ideal for large families |
| **Circular chart** | A 360° ancestor wheel, up to 10 generations |

For each chart, you choose the title, the number of generations, the details shown (years, dates, places) and the color palette.

| Interactive fan chart | Printable circular chart | Dark mode |
|---|---|---|
| ![Family tree fan chart view](docs/en/fan-chart.png) | ![Printable circular family tree](docs/en/circular-chart.png) | ![Rootlet in dark mode](docs/en/dark-mode.png) |

## Rootlet vs other genealogy software

| | **Rootlet** | MyHeritage (free plan) | Ahnenblatt | Ancestris | Gramps |
|---|---|---|---|---|---|
| Price | **Free** | Free up to 250 people | Paid (free demo version) | Free | Free |
| Number of people | **Unlimited** | 250 | Unlimited | Unlimited | Unlimited |
| Online account | **None** | Required | None | None | None |
| Where your data lives | **On your computer** | Online | On your computer | On your computer | On your computer |
| Windows / macOS / Linux | **Yes / Yes / Yes** | In the browser | Windows only | Yes, with Java | Yes |
| Ease of use | **Modern interactive tree, "+" buttons** | Modern | Classic interface | Complete but technical | Complete but technical |
| Printable charts | **5 modern layouts, PDF / PNG / SVG** | Yes | Yes | Yes | Yes |
| Map of places | **Pins, heatmap, migrations, printable map** | Yes (FamilyMap) | No | Yes | Yes |
| GEDCOM | **Import and export** | Import and export | Import and export | Native format | Import and export |

In short:

- **Coming from MyHeritage?** Rootlet keeps the feel of "My tree" (family view, "+" buttons, side panel), with no subscription and no size limit. MyHeritage's free plan stops at 250 people, and beyond that you can't add anyone. Export your GEDCOM from MyHeritage, then import it into Rootlet.
- **Using Ahnenblatt?** Rootlet offers a clearer, more visual interface, and also runs on Mac and Linux.
- **Find Ancestris or Gramps too complex?** Rootlet focuses on the essentials, with quick entry and a readable tree, and no Java to install.

MyHeritage's automatic record matches and DNA matches are not included, since they rely on MyHeritage's online databases.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `Ctrl` + `K` or `/` | Search for a person |
| `1` to `6` | Family, pedigree, descendant, fan, list and map views |
| Arrow keys | Move from one person to the next |
| `Enter` | Center the tree on the selected person |
| `E` | Edit the selected person |
| `+` / `-` / `0` / `H` | Zoom in, zoom out, fit all, back to center |
| `Ctrl` + `Z` / `Ctrl` + `Y` | Undo / redo |

## FAQ

**Is Rootlet really free?** Yes. There is no paid version, no subscription, no ads and no limit on the number of people.

**How do I move my MyHeritage tree to Rootlet?** On MyHeritage, export your tree as GEDCOM (Family tree menu → Manage trees, then export to GEDCOM). In Rootlet, click "Import a GEDCOM". People, families, events, places and notes are carried over.

**Is my data sent over the Internet?** No. Rootlet works entirely offline and has no server. Only the map background and the automatic location of places use the Internet, when you open the Map view.

**Which languages are available?** English, French, Spanish, German, Italian, Portuguese and Polish. Rootlet follows your device language and you can change it from the flag button.

**How do I back up my tree?** It is saved automatically in `Documents/Rootlet/Trees`. Copy that folder wherever you like (USB stick, cloud). The ☰ menu → "Export / back up" also saves a copy or a GEDCOM file.

---

## Support Rootlet

Rootlet is free and open source, and it will stay that way: no paid version, no account, no ads, no limit on the number of people. It is built in spare time, for everyone who wants to keep their family history at home.

If Rootlet helps your research, you can buy me a coffee on **[Ko-fi](https://ko-fi.com/josiolamenace)** ☕

Not in a tipping mood? A ⭐ on this page, a bug report, or a word to a fellow genealogist helps just as much.

[![Support Rootlet on Ko-fi](https://img.shields.io/badge/Ko--fi-Buy%20me%20a%20coffee-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/josiolamenace)

---

## Development

This section is only for people working on the code.

```bash
npm install
npm test               # tests (model, GEDCOM, layouts, charts)
npm run build          # dist/Rootlet.html (single file) and dist/web (installable version)
npm run desktop        # desktop app in development mode (requires Rust)
npm run desktop:build  # installer for the current system
```

The interface is written in TypeScript and [Preact](https://preactjs.com). The desktop app uses [Tauri](https://tauri.app), which relies on the system's web engine, so the installer is only a few MB.

- `src/model`: data, undo, storage, dates, search, checks
- `src/gedcom`: GEDCOM reading and writing (UTF-8, ANSEL, Windows-1252)
- `src/views`: tree layouts and canvas rendering
- `src/charts`: printable SVG charts
- `src/ui`: interface
- `src/i18n`: translations (French source strings, one JSON dictionary per language)
- `src-tauri`: desktop app (window, files in Documents/Rootlet, .ged and .rootlet file associations)

### Releasing a new version

Bump the `version` field in `package.json` (for example `1.3.0`), then push to `main`. GitHub Actions creates the release with the Windows, macOS and Linux installers and `Rootlet.html`, using `RELEASE_NOTES.md` as the description.

MIT License.
