# Considra research data: format 0.2

This describes the anonymised file that the Considra app exports under Settings → Research data. It is the format a future open dataset of home-brewed coffee would use: each record links a cup's sensory description to its recipe and to the mineral composition of its brew water.

Version 0.2 is a draft. Nothing is sent anywhere yet; the file stays with whoever exports it.

## Files

- **JSON** (`considra-research-YYYY-MM-DD.json`): an object with `schema` (`considra-research/0.2`), `exported` (year and month), `licence_suggested` and `records`, a list with one record per tasting. This is the reference format.
- **CSV** (`considra-research-YYYY-MM-DD.csv`): the same records as a flat table, one row per tasting. Lists are joined with `;`. Empty cells mean "not recorded".

## Privacy by design

- **Opt-in.** A file is only made when its owner taps Export.
- **No free text.** Comments, "as it cooled" notes, coffee notes, the roaster's tasting notes, and the names given to coffees, recipes and waters are never exported. Own flavour descriptors are exported only as their family (`id: "custom"`).
- **No exact times.** Only the year and month of a tasting (`month`). Roast freshness is given as day counts, not as dates.
- **No device or account data.**
- **Pseudonymous IDs.** `contributor_id` is a random identifier created once on the phone. `record_id` is a hash of a secret kept on the phone and the tasting, so it is stable across exports but cannot be traced back. The app's internal IDs, which encode a timestamp, are never exported. Both values travel with the app's backups, so they stay the same on a new phone.
- **Example data and café cups are never exported**, and tastings without flavour notes, scores or extraction feel are skipped. A café cup (logged at a café since app version 1.18.0) has no recipe or water of the user's own, and its café and city would say where the user has been.
- **User-entered labels** that describe the coffee and equipment (roaster, origin, region, producer, variety, grinder, grind, filter) are kept, trimmed to 60 characters. They describe products, not people, but they are typed by hand: check them before publishing a combined dataset.

## Record fields (JSON)

### Top level

| Field | Type | Meaning |
| --- | --- | --- |
| `schema` | string | Always `considra-research/0.2` for this version. |
| `record_id` | string | 24 hex characters; stable, anonymous ID of the tasting. |
| `contributor_id` | string | Random ID of the contributing phone (UUID). Lets analyses separate taster effects from coffee and water effects. |
| `month` | string | `YYYY-MM` of the tasting. |
| `coffee` | object or null | The coffee, if one was linked. |
| `brew` | object | How it was brewed. |
| `water` | object or null | The brew water, if one was linked (from the tasting, or else from its recipe). |
| `tasting` | object | What was perceived. |

### `coffee`

| Field | Type | Meaning |
| --- | --- | --- |
| `roaster` | string or null | Roaster name as entered. |
| `country` | string or null | Producing country as entered (the app suggests a standard list). |
| `region` | string or null | Region as entered. |
| `producer` | string or null | Farm, producer or washing station as entered. |
| `variety` | string or null | Variety or varieties as entered, e.g. `SL28, SL34`. |
| `process` | string or null | One of Washed, Natural, Honey, Anaerobic, Carbonic maceration, Wet-hulled, Co-fermented, Experimental, Other. |
| `roast_level` | string or null | One of Ultra-light, Light, Medium-light, Medium, Medium-dark, Dark. |
| `altitude_m` | number or null | Growing altitude in metres. |
| `days_off_roast` | integer or null | Calendar days between the roast date and the tasting, freezer time included. |
| `rest_days` | integer or null | Days the coffee has aged: days off roast minus the days it spent frozen. For a dose taken from the freezer, the days between roasting and freezing, plus the days since thawing if the whole bag was thawed. Equal to `days_off_roast` for coffee that was never frozen. |
| `frozen` | boolean or null | True if this dose had been frozen (the coffee has a freezing date on or before the tasting, and the taster did not mark the dose as never frozen). Null when the roast date is unknown. |
| `days_frozen` | integer or null | Days between freezing and thawing, or between freezing and the tasting for a dose taken straight from the freezer. Null if not frozen. |

### `brew`

Values come from what was recorded with the tasting, and otherwise from the linked recipe.

| Field | Type | Unit | Meaning |
| --- | --- | --- | --- |
| `method` | string or null | | Brewer, e.g. V60, Orea, AeroPress, Espresso. |
| `dose_g` | number or null | g | Ground coffee. |
| `water_g` | number or null | g | Brew water. |
| `ratio` | number or null | g water per g coffee | |
| `temp_c` | number or null | °C | Water temperature. |
| `grinder` | string or null | | Grinder model, from the recipe. |
| `grind` | string or null | | Grind setting as written by the user; only comparable within one grinder model. |
| `filter` | string or null | | Filter paper or type. |
| `brew_time_s` | integer or null | s | Total brew time. |
| `beverage_g` | number or null | g | Weight of the finished drink. |
| `tds_pct` | number or null | % | Total dissolved solids, from a refractometer. |
| `ey_pct` | number or null | % | Extraction yield = TDS × beverage ÷ dose. |
| `pours` | list | | Pour schedule from the recipe: `t_s` (start, s) and `to_g` (cumulative scale reading, g). |

### `water`

The composition is **calculated** by the app from bottle labels or a tap-water report and the salts or concentrates in the recipe. It is not measured, so real values can differ.

| Field | Type | Unit | Meaning |
| --- | --- | --- | --- |
| `base` | string | | `distilled`; `bottled:<brand>` for a bottled water from the app's list (montcalm, mont-roucous, spa-reine, volvic, wattwiller, evian); `tap` for a city's tap water from the app's list (the city is not exported; up to 1.18 this was `tap:paris`); `label` for another water entered from its mineral values; `tap-from-gh-kh` for tap water entered as hardness and alkalinity. |
| `base_share_pct` | number | % | Share of the batch that is base water; the rest is distilled water. |
| `mode` | string | | `target-gh-kh` (salts calculated to hit a target) or `own-salts` (salts entered by the user). |
| `salts_mg_per_l` | list | mg/L | Added salts: `salt` (epsom, mgcl2, cacl2, cacl2a, gypsum, nahco3, khco3), `formula`, `mg_per_l`. Hydrated forms are counted with their water of crystallisation. |
| `ions_mg_per_l` | object | mg/L | Ca, Mg, Na, K, HCO3, SO4, Cl in the finished water. |
| `gh_ppm_caco3` | number | mg/L as CaCO₃ | General hardness, 100.087 × ([Ca]/40.078 + [Mg]/24.305) with concentrations in mg/L. |
| `kh_ppm_caco3` | number | mg/L as CaCO₃ | Alkalinity, 50.04 × [HCO₃⁻]/61.016. |
| `source` | string | | Always `calculated` in this version. |

### `tasting`

| Field | Type | Meaning |
| --- | --- | --- |
| `notes` | list | Flavour notes: `id` (descriptor ID, see below), `family` (floral, fruity, sour, green, other, roasted, spices, nutty, sweet), `sca` (true if the descriptor is on the SCA/WCR Coffee Taster's Flavor Wheel), `intensity` (1 faint, 2 clear, 3 dominant), `phases` (any of Aroma, Hot, Cooling, Finish). |
| `intensity_0_5` | object | Perceived intensity of acidity, sweetness, body and bitterness, 0 (none) to 5 (very high), or null. |
| `acidity_kind` | list | Any of Citric, Malic, Tartaric, Phosphoric, Lactic, Acetic. |
| `acidity_character` | list | Any of Bright, Juicy, Crisp, Sparkling, Tart, Soft, Round, Sharp, Sour. |
| `mouthfeel` | list | Any of Tea-like, Light, Silky, Juicy, Syrupy, Creamy, Round, Velvety, Buttery, Oily, Heavy, Thin, Watery. |
| `finish_length` | string or null | Short, Medium or Long. |
| `finish` | list | Any of Clean, Sweet, Lingering, Fruity, Savoury, Bitter, Drying, Astringent, Chalky, Sour. |
| `extraction_feel` | integer or null | −2 sour and thin, −1 a bit sour, 0 balanced, 1 a bit bitter, 2 bitter and drying. |
| `strength_feel` | integer or null | −2 watery, −1 a bit weak, 0 right, 1 a bit strong, 2 heavy. |
| `cva_affective_1_9` | object | SCA Coffee Value Assessment affective scores, 1 to 9, for fragrance, aroma, flavor, aftertaste, acidity, sweetness, mouthfeel, overall; null where not scored. |
| `cva_score` | number or null | 0.65625 × (sum of the eight) + 52.75, rounded to 0.25, only when all eight are scored. |

Descriptor IDs are lower-case slugs of the English names, e.g. `blackcurrant`, `orange-blossom`, `dark-chocolate`. The full list, with family, group and SCA flag, is in `js/lexicon.js` of the app's source.

## CSV columns

`record_id`, `contributor_id`, `month`; `coffee_roaster`, `coffee_country`, `coffee_region`, `coffee_producer`, `coffee_variety`, `coffee_process`, `coffee_roast_level`, `coffee_altitude_m`, `coffee_days_off_roast`, `coffee_rest_days`, `coffee_frozen`, `coffee_days_frozen`; `method`, `dose_g`, `water_g`, `ratio`, `temp_c`, `grinder`, `grind`, `filter`, `brew_time_s`, `beverage_g`, `tds_pct`, `ey_pct`, `pours` (`t_s:to_g;…`); `water_base`, `water_base_share_pct`, `water_mode`, `water_salts_mg_per_l` (`salt:mg_per_l;…`), `Ca_mg_per_l` … `Cl_mg_per_l`, `gh_ppm_caco3`, `kh_ppm_caco3`; `notes` (`id:intensity:phase+phase;…`), `note_families`; `intensity_acidity`, `intensity_sweetness`, `intensity_body`, `intensity_bitterness`; `acidity_kind`, `acidity_character`, `mouthfeel`, `finish_length`, `finish`; `extraction_feel`, `strength_feel`; `cva_fragrance` … `cva_overall`, `cva_score`.

## Things to keep in mind when analysing

- **Scores measure liking.** CVA affective scores record how much a taster liked each attribute, not an objective quality, so they are best compared within a contributor. Descriptive data (notes, intensities, structure) compares better across people.
- **Water is calculated, not measured** (see above). Bottled-water values come from the bottle labels.
- **Grind settings** depend on the grinder and its calibration.
- **Freshness:** use `rest_days` rather than `days_off_roast` for staling and degassing effects, since many home brewers freeze their coffee. Freezing and thawing dates are entered by hand and can be missing.
- **Self-selected tasters and coffees.** Contributors are home brewers who chose to share; their coffees lean towards light-roasted specialty coffee.

## Licence

Suggested: CC0 1.0 (no rights reserved), so the data can be reused without conditions. CC BY 4.0 is the alternative if attribution should be required.

## Changes

- **0.2** (December 2026): the identifier followed the app's renames, from `coffea-research` to `sl8-research` (app 1.8) and then `considra-research` (app 1.9); fields unchanged. Added `rest_days`, `frozen` and `days_frozen` to `coffee`; day counts now use calendar days, ignoring the time of day.
- **0.1** (December 2026): first draft.
