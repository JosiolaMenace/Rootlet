## Rootlet, free and offline family tree software

Rootlet is a **real desktop program** for Windows, macOS and Linux. Your trees are saved automatically as files in `Documents/Rootlet`.

### ⬇️ Download

| Your computer | Download |
|---|---|
| **Windows** 10 / 11 | [**Download for Windows**](https://github.com/rootlet-dev/Rootlet/releases/download/v{{VERSION}}/Rootlet_{{VERSION}}_x64-setup.exe) |
| **Mac** (Intel and Apple Silicon) | [**Download for Mac**](https://github.com/rootlet-dev/Rootlet/releases/download/v{{VERSION}}/Rootlet_{{VERSION}}_universal.dmg) |
| **Linux** | [AppImage, any distribution](https://github.com/rootlet-dev/Rootlet/releases/download/v{{VERSION}}/Rootlet_{{VERSION}}_amd64.AppImage) · [.deb for Ubuntu and Debian](https://github.com/rootlet-dev/Rootlet/releases/download/v{{VERSION}}/Rootlet_{{VERSION}}_amd64.deb) |
| No installation | [Rootlet.html](https://github.com/rootlet-dev/Rootlet/releases/download/v{{VERSION}}/Rootlet.html), opens in your browser |

You only need one file. The others in the list below (`.sig`, `.tar.gz`, `latest.json`) are used by the automatic updates.

> The installers are not digitally signed yet. On **Windows**, if "Windows protected your PC" appears, click **More info → Run anyway**. On **macOS**, **right-click → Open** the first time.

### New in 1.5.1
- Simpler downloads: one link per system at the top of this page, and fewer files to choose from
- Generation settings now count the person: 1 = the person alone, 2 = with their parents (or children), 3 = up to grandparents… Each slider says what it shows. Your current views stay the same

### New in 1.5: updates inside Rootlet
- Rootlet can look for a new version each time it opens, if you agree (it asks once; change it anytime in the ☰ menu)
- The ☰ menu shows an **Updates** box with your version, a refresh button and, when a new version is out, an **Update** button that downloads, installs and restarts Rootlet (Windows, macOS, Linux AppImage). Updates are signed: Rootlet only installs versions published by the project
- Linux .deb and the single-file version show a link to the new version
- Map: the generations filter now counts the reference person (1 = the person, 2 = with parents, 3 = with grandparents)

> Versions before 1.5 cannot update themselves: install 1.5 once by hand, the next ones will come through the app.

### New in 1.4.1: editable SVG maps
- The map print dialog exports **SVG**, sized to the paper format (A4 or A3)
- In the clean style the map itself is vector: water, rivers, borders, roads and place names are shapes and text in named layers, so every colour can be changed in Illustrator, Figma or Inkscape
- Satellite and street backgrounds and the heatmap are images embedded in the file (no more missing links in Illustrator)
- Print / PDF now prints the SVG: names, pins and legend stay sharp and selectable

### New in 1.4: verified sources ✓
- Cite sources on every fact, with their quality (GEDCOM `QUAY`: direct evidence, indirect evidence, questionable, unreliable)
- A discreet mark shows facts **validated by you** or **verified by AI**, and Tools → Verified sources lists the AI-verified facts to validate in one click
- The mark travels in GEDCOM (`_VERIFIED` block plus a readable note). Every exported GEDCOM explains the convention in its header, so AI agents (Claude, ChatGPT, Gemini, Grok…) know how to mark the facts they check
- Safeguards: marks without a cited source are ignored, and a fact changed after its verification goes back to "to re-check"
- Public description of the convention: https://rootlet-dev.github.io/Rootlet/spec/verified/

### New in 1.3: Rootlet speaks your language 🇬🇧 🇫🇷 🇪🇸 🇩🇪 🇮🇹 🇵🇹 🇵🇱
- The whole interface is available in **English, French, Spanish, German, Italian, Portuguese and Polish**
- Rootlet opens in your device language (English otherwise); switch at any time with the **flag button**, on the welcome screen or in Settings
- Dates, month names, plurals, relationship names (1st cousin once removed, Urgroßvater, prima segunda…) and printed charts and maps follow the chosen language
- Dates can be typed in any of these languages ("about 1850", "um 1850", "hacia 1850"…)
- The Windows installer is multilingual
- New trees are stored in `Documents/Rootlet/Trees` (existing `Arbres` folders keep working)

### Recent features
- **Family map** (1.2): OpenStreetMap map of births, marriages and deaths, direct-line filter, pins, heatmap, migrations, printable in clean or satellite style
- **New logo** (1.2.1)
- Family view with unlimited generations, pedigree, descendant, fan and list views
- "+" buttons, full person profiles with 40+ event types, photos, sources, undo and redo
- GEDCOM import and export (MyHeritage, Geneanet, Ancestry, Heredis, Ahnenblatt, Ancestris, Gramps…)
- Consistency checker, missing facts, duplicates, relationship calculator, statistics
- Printable charts: ancestor, descendant, hourglass, sunburst and circular, as PDF, PNG or SVG

---

**En français :** la 1.5 se met à jour toute seule depuis le menu ☰ (si vous l'acceptez au premier lancement) ; installez-la une fois à la main. La 1.4.1 exporte la carte en SVG modifiable (au style épuré, la carte elle-même est vectorielle, en calques nommés). Nouveauté de la 1.4, les sources vérifiées : chaque fait peut citer ses sources et porter une marque « validé par vous » ou « vérifié par IA », qui voyage dans les fichiers GEDCOM et que les agents IA savent poser. Depuis la 1.3, Rootlet est disponible en 7 langues (anglais, français, espagnol, allemand, italien, portugais, polonais). Il suit la langue de votre appareil et se change avec le bouton drapeau. Les dates, les liens de parenté et les impressions suivent la langue choisie.
