# Considra

*Coffea atypica*

(Called Bloom until version 1.4, Coffea until 1.7 and SL8 in 1.8. The name hides Sidra, a coffee variety from Ecuador, inside "consider".)

A small installable web app (PWA) for pour-over coffee: brew recipes with a pour timer, brew-water chemistry, and a detailed tasting log with charts.

Everything runs in the browser and is stored on the phone (localStorage). There is no server and no build step; the files in this folder are the app.

## Install on a phone

1. Host this folder on any HTTPS static host (GitHub Pages works: Settings → Pages → deploy from the `main` branch, root folder).
2. Open the URL in Chrome on Android and choose **Install app** from the menu. On iPhone, use Safari → Share → **Add to Home Screen**.

## Updating

Change the files, then bump `VERSION` in `sw.js`. Installed copies show an "Update" prompt the next time they open.

## What's inside

| File | What it does |
| --- | --- |
| `js/brew.js` | Recipes, live scaling, pour-schedule generator (even pours, 4:6), brew timer with vibration and wake lock; “Try a V60 brew” on the empty Recipes screen, a ready-made brew that saves nothing unless you keep it |
| `js/water.js`, `js/chem.js` | Water from target GH/KH (solver) or from your own salts and concentrates; base water from a label or from GH/KH (TH/TAC); units ppm CaCO₃, °f, °dH; a city’s tap water as a starting water, found by a search, with its source and year; a Safe water page on food-grade salts and storing low-mineral water |
| `js/radar.js` | Flavour radar on the tasting page: strength per flavour direction (0–5, from note intensities), zero on an inner ring, the coffee's average dashed |
| `js/tap.js` | Tap water of 137 cities (Europe, North America, Australia and New Zealand; 87 in France, 4 in Belgium), each with its water company or health authority, year and link; ids are stored in waters, so never rename one |
| `js/link.js` | Share links: a brew or water recipe packed into a few hundred bytes after the # of a link (never sent to the server), shown as a QR code too; opening one shows the recipe and saves it only when asked |
| `js/qr.js` | QR code encoder (byte mode, versions 1–40), drawn as SVG |
| `js/bagtext.js` | Reads the text of a coffee bag's label (typed, pasted or scanned) into coffee fields: roaster, name, country, region, producer, variety, process, altitude, roast level, roast date, tasting notes; English, French and Chinese labels, and labels with no headings (country | region | farm) |
| `js/bagimage.js` | Gets a label photo ready for the text reader: 2000 px, straightened when tilted, darkest colour channel (so light text on a coloured band reads too) |
| `js/bagscan.js` | “Fill from the bag” sheet on the coffee form: scan a label with the phone’s camera app (or choose a photo, or paste its text), tick what goes into the form |
| `vendor/tesseract/` | Tesseract.js 7 text reader (Apache 2.0) with English, French and Chinese (simplified) data, loaded only when someone scans a label and cached apart from the app; see its README |
| `js/roast.js` | Home roasting, off until switched on in Settings: a Roasts tab logging each batch (green coffee, weights, preheat and charge, yellowing, first crack and drop with temperatures, set-temperature changes, roast colour), weight loss, roast time and development time and %, a phase bar and a sketch of the roast curve, a full-screen roast timer that survives a reload, Roast again, and a coffee made for every batch so tastings and Insights work on it |
| `js/share.js` | Share a tasting as an image, drawn on the phone: Instagram post (4:5) or Story (9:16), with switches for the score, recipe, water and café |
| `js/year.js` | “Your year in coffee”, reached from Insights: one image with the year's cups, best coffee, most-used water, top flavours and a radar (relative: the strongest direction reaches the edge); from three cups in a year, example data left out; in January it still offers the year that just ended |
| `js/trail.js` | Dial-in trail on a coffee's page once it has two brews: the score of each brew, and what changed from the one before (grind, temperature, dose, ratio, water, method, filter, pours) |
| `js/i18n.js`, `js/lang/` | French and Dutch. Screens are written in English; this layer translates the page's text and labels before it is painted, from the English text to `js/lang/fr.js` or `nl.js`. A text with no translation shows in English, so after changing or adding a sentence, change its key in both files. Names and notes people typed are left alone; words drawn on images go through `tr()`. The language follows the phone unless one is chosen in Settings |
| `js/taste.js`, `js/lexicon.js` | Quick log (flavours, balance, an overall score and a line) or the full form, remembered between tastings. Tastings brewed at home or poured at a café (café, city, coffee, roaster and method; brew details optional). Tasting form: SCA/WCR flavour-wheel descriptors plus about 140 extra ones and your own (filed in a family and, if you like, a group such as Stone fruit, which places them in the picker and on the radar; changeable in Settings), each with intensity (faint/clear/dominant) and when you noticed it (aroma, hot, cooling, finish); acidity kind and character, mouthfeel, finish; extraction and strength feel; SCA CVA affective scores (1–9, cupping score S = 0.65625·Σ + 52.75) |
| `js/model.js` | Suggestions for the next brew (from how the cup felt and from EY/TDS) and recipe variants |
| `js/insights.js`, `js/charts.js` | Brewing control chart, score vs any variable with a least-squares fit (roast variables too, when you log roasts), flavour fingerprints, best recipes, waters and coffees; your own brews, café cups or both, and best cafés |
| `js/store.js`, `js/settings.js` | Storage, JSON backup export/import, privacy page |
| `privacy.html` | A static copy of the privacy page, at coffee.walschaers.com/privacy.html, for Google Play; change it together with the page in `js/settings.js` |
| `js/backup.js` | Automatic backup: writes a fresh backup over a file you chose once (File System Access API) when the app opens and the last one is older than the interval (default a week); a reminder where the browser can't write files |

## Chemistry notes

* GH = 100.087 · ([Ca]/40.078 + [Mg]/24.305), KH = 50.04 · [HCO₃⁻]/61.016, all in mg/L as CaCO₃.
* The solver splits the target hardness into Ca and Mg by the chosen calcium share, subtracts what the base water already contributes, and converts the remaining millimoles into grams of the chosen salts (hydrates included).
* Presets are the Barista Hustle "DIY water recipes redux" targets (Epsom salt + baking soda).

Fonts: Barlow and Barlow Condensed (SIL Open Font License, see `fonts/OFL.txt`), served from `fonts/` as woff2 files (Latin and extended Latin, from Fontsource), so the app makes no requests to Google. The app icons are PNG files in `icons/` (192 and 512 px, standard and maskable).

## Licence

Copyright 2026 Mattia Walschaers. Licensed under the Apache License 2.0 (see `LICENSE`), which gives no right to use the name Considra.
