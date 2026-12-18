// Reads the text of a coffee bag's label (pasted, or read from a photo by scan.js) and
// fills in the coffee form. Everything happens on the phone. The parser looks for the
// labels roasters print (Origin, Pays, Variété, Process, Torréfié le …, in English,
// French and a few other languages) and falls back on the app's own lists of countries,
// varieties, processes and roasters. Nothing is invented: a field it can't find stays empty.
import { COUNTRIES, VARIETIES, ROASTERS } from './catalog.js';
import { NOTES } from './lexicon.js';

// lower case without accents, same length as the input (so positions carry over)
export const fold = (s) => String(s).split('').map((c) => (c.normalize('NFD')[0] || c).toLowerCase()).join('');

// ---- label words ----
// field: where the value goes (null = recognised so it doesn't spill into a neighbour, then ignored)
// bare: may stand without a colon or arrow after it ("Pays Panama"), so only at the start of a line
// or after another label's value; anywhere: may appear in the middle of a line ("200g - Torréfié le …")
const LABELS = [
  ['origin', 'origine|origin|country|countries|pays|herkunftsland|herkunft|land|pais|paese|provenance|provenienza|herkomst', 1],
  ['region', 'regions?|regione|regio|zone|area|gebied|provincia|province|departamento|departement|district|county area', 1],
  ['producer', 'producteurs?|producers?|productores?|produttori|produttore|produzenten|produzent|farmers?|growers?|fermiers?|washing station|station de lavage|lavadero', 1],
  // words that also end a farm's name ("Ruera Estate"): a label only at the start of a line
  ['producer', 'farms?|fermes?|cooperative|cooperativa|cooperatives?|wet mill|station|stations|mill', 1, 0, 1],
  ['producer', 'fincas?|hacienda|fazenda', 0, 0, 1], // "FINCA ROSMA" is a name; "Finca: …" a label
  ['variety', 'varietes?|varieties|variety|varietals?|cultivars?|varieta|variedad(?:es)?|sorten?|varieteit(?:en)?|variedade', 1],
  ['process', 'methode de sechage|methode|processing method|process(?:ing)?|processus|procede|traitement|proceso|procesamiento|processo|aufbereitung|verwerking|drying method|method', 1],
  ['altitude', 'altitude|elevation|altura|hohe|hoogte|altitudine|alt\\.', 1],
  ['roastDate', 'torrefie le|torrefie|date de torrefaction|roasted on|roast date|roasted|roast|geroestet am|gerostet am|gebrand op|tostado el|tostado|torrefatto il', 1, 1],
  ['roasterNotes', 'notes de degustation|notes aromatiques|notes|tasting notes|flavou?r notes|cup notes|cupping notes|in the cup|we taste|aromes|smaakprofiel|smaaknoten|geschmack|notas de cata|notas|note di degustazione', 1, 1],
  ['roasterNotes', 'flavou?rs?|saveurs?|sabor', 1], // not "anywhere": "(Flavor Curve)" is a chart title
  [null, 'recolte|harvest|harvested|crop|cosecha|ernte|oogst|raccolto', 1],
  // cupping-sheet rows (Aroma, Acidity, Body …) and trade details, so their values don't spill into a neighbour
  // (soft: they don't mark the start of the label table, which the coffee's name sits above)
  [null, 'aroma|aromas|aftertaste|arriere-gout|acidity|acidite|body|balance|lot ?size|quality|trade', 1, 0, 0, 1],
  [null, 'dluo|ddm|best before|a consommer de preference avant le|use by|bbd|mhd|tht|degassing until|degazage|open after', 1, 1],
  [null, 'poids net|net weight|poids|weight|netto|peso neto|peso|net', 1],
  [null, 'ingredients|ingredienten|zutaten', 1],
  [null, 'screen size|grade|lot number|cupping score|score|sca score|importer|importateur|exporter|grind|mouture', 1],
];
// "Torréfié filtre" and the like are roast styles, not dates; "Lecho washing station" keeps its "station"
const NOT_A_LABEL = /^(torrefie (filtre|espresso|omni)|roast(ed)? for (filter|espresso)|filter roast|espresso roast|omni roast)/;
const LABEL_RE = LABELS.map(([field, words, bare, anywhere, startOnly, soft]) => ({ field, bare: !!bare, anywhere: !!anywhere, startOnly: !!startOnly, soft: !!soft, re: new RegExp(`(?:^|[^a-z0-9])(${words})(?=$|[^a-z0-9])`, 'g') }));

// ---- countries (the producing countries Considra knows, in several languages) ----
const COUNTRY_ALIASES = {
  Ethiopia: 'ethiopia|ethiopie|athiopien|etiopia|ethiopian', Kenya: 'kenya|kenia', Rwanda: 'rwanda|ruanda', Burundi: 'burundi',
  Uganda: 'uganda|ouganda', Tanzania: 'tanzania|tanzanie|tansania', 'DR Congo': 'dr congo|rd congo|drc|r\\.d\\. congo|congo|kongo',
  Malawi: 'malawi', Zambia: 'zambia|zambie|sambia', Yemen: 'yemen|jemen', Colombia: 'colombia|colombie|kolumbien',
  Brazil: 'brazil|bresil|brasil|brasilien|brazilie', Peru: 'peru|perou', Bolivia: 'bolivia|bolivie|bolivien', Ecuador: 'ecuador|equateur',
  Panama: 'panama', 'Costa Rica': 'costa rica', Guatemala: 'guatemala', Honduras: 'honduras', 'El Salvador': 'el salvador|salvador',
  Nicaragua: 'nicaragua', Mexico: 'mexico|mexique|mexiko', Jamaica: 'jamaica|jamaique|jamaika',
  'Dominican Republic': 'dominican republic|republique dominicaine|republica dominicana|dominikanische republik', 'Hawaii (USA)': 'hawaii|hawai|kona',
  Indonesia: 'indonesia|indonesie|indonesien|sumatra|sulawesi', 'Papua New Guinea': 'papua new guinea|papouasie-nouvelle-guinee|papouasie nouvelle guinee|papua-neuguinea|png',
  India: 'india|inde|indien', China: 'china|chine|yunnan', Taiwan: 'taiwan', Thailand: 'thailand|thailande', Myanmar: 'myanmar|birmanie|burma',
  Vietnam: 'vietnam|viet nam', Laos: 'laos', Philippines: 'philippines|filipinas|philippinen', 'Timor-Leste': 'timor-leste|timor leste|east timor|timor oriental|timor',
};
const COUNTRY_LIST = Object.entries(COUNTRY_ALIASES).flatMap(([c, a]) => a.split('|').map((w) => [w, c])).sort((a, b) => b[0].length - a[0].length);
const COUNTRY_RE = new RegExp(`(?:^|[^a-z])(${COUNTRY_LIST.map(([w]) => w).join('|')})(?=$|[^a-z])`);
const COUNTRY_OF = Object.fromEntries(COUNTRY_LIST.map(([w, c]) => [w.replace(/\\/g, ''), c]));
export function findCountry(s) {
  const m = COUNTRY_RE.exec(fold(s));
  if (!m) return null;
  const at = m.index + m[0].indexOf(m[1]);
  return { country: COUNTRY_OF[m[1]] || COUNTRIES.find((c) => fold(c) === m[1]) || m[1], at, end: at + m[1].length };
}

// ---- processes: the first rule that matches wins, so the more specific ones come first ----
const PROCESS_RULES = [
  ['Co-fermented', /co-?ferment|co ferment|infused|infusion/],
  ['Carbonic maceration', /carbonic|maceration carbonique|maceracion carbonica/],
  ['Anaerobic', /anaerob|\bana\.|\bana\b|anoxic/],
  ['Wet-hulled', /wet[- ]hulled|giling basah/],
  ['Honey', /honey|\bmiel\b|pulped natural|semi[- ]lave/],
  ['Natural', /natural|\bnature\b|naturel|natuurlijk|naturale|natur\b|dry process|sun[- ]dried|voie seche/],
  ['Washed', /washed|\blavee?s?\b|lavado|lavato|gewaschen|gewassen|wet process|voie humide/],
  ['Experimental', /experimental|thermal shock|koji|yeast|levure/],
];
export function processOf(s) {
  const f = fold(s);
  return PROCESS_RULES.find(([, re]) => re.test(f))?.[0] || '';
}

// ---- varieties ----
const vkey = (s) => fold(s).replace(/[\s\-–.]/g, '');
const VARIETY_OF = Object.fromEntries(VARIETIES.filter((v) => !v.includes(',')).map((v) => [vkey(v), v]));
Object.assign(VARIETY_OF, { geisha: 'Gesha', gesha: 'Gesha', catuai: 'Catuaí', bourbonrose: 'Pink Bourbon', rosebourbon: 'Pink Bourbon', mocha: 'Mokka', ruiru: 'Ruiru 11', ethiopianheirloom: 'Heirloom', heirlooms: 'Heirloom' });
function normVariety(part) {
  const p = part.trim().replace(/\s+/g, ' ');
  if (!p) return '';
  const k = vkey(p);
  if (VARIETY_OF[k]) return VARIETY_OF[k];
  const m = /^([^\s]+(?:\s[^\s\d]+)?)\s+(.+)$/.exec(p); // "GESHA 1931", "Pink Bourbon 2"
  if (m) {
    for (const head of [m[1], m[1].split(' ')[0]]) {
      const v = VARIETY_OF[vkey(head)];
      if (v) return `${v} ${p.slice(head.length).trim()}`;
    }
  }
  return titleCase(p);
}
export function varietyOf(s) {
  const parts = s.split(/\s*(?:,|\/|&|\+|;|\band\b|\bet\b|\by\b|\s[-–—]\s)\s*/i).filter(Boolean);
  return [...new Set(parts.map(normVariety).filter(Boolean))].join(', ');
}

// ---- tidying words ----
const KEEP_UPPER = new Set(['AA', 'AB', 'AAA', 'PB', 'SL', 'TOP', 'USA', 'DRC', 'RD', 'CWS', 'PNG', 'CM', 'II', 'III', 'IV', 'XO', 'EP', 'FW', 'SHB', 'SHG', 'HB', 'EAP', 'KR']);
const SMALL = new Set(['de', 'la', 'el', 'del', 'los', 'las', 'y', 'of', 'and', 'the', 'du', 'des', 'le', 'les', 'di', 'da', 'do', 'dos', 'das', 'et', 'en', 'van', 'von', 'der', 'e']);
// Title Case for text printed in capitals; anything already in mixed case is left alone
export function titleCase(s) {
  if (/[a-zà-ÿ]/.test(s)) return s;
  return s.split(/(\s+)/).map((w, i) => {
    if (/^\s+$/.test(w) || /\d/.test(w)) return w;
    if (KEEP_UPPER.has(w.replace(/[^A-Z]/g, ''))) return w;
    if (/^[B-DF-HJ-NP-TV-XZ]{2,3}$/.test(w)) return w; // a code with no vowel, such as WX or SHB
    if (w === 'COE') return 'CoE';
    const low = w.toLowerCase();
    if (i > 0 && SMALL.has(low)) return low;
    return low.replace(/(^|[-'’(\[/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  }).join('');
}
const dashes = (s) => s.replace(/\s+[-–—]\s+/g, ' – ');
const tidy = (s) => dashes(titleCase(s.replace(/\s+/g, ' ').trim()));
// "VIOLET | BLUEBERRY | MANGO" → "Violet, blueberry, mango"
function notesOf(s) {
  const t = s.replace(/\s*(?:\||\/|•|·|;|,)\s*/g, ', ').replace(/\s+/g, ' ').replace(/^[,\s]+|[,\s.]+$/g, '');
  const low = t.toLowerCase();
  return low.charAt(0).toUpperCase() + low.slice(1);
}

// a line like "VIOLET BLUEBERRY MANGO" (the separators lost by OCR): split it with the flavour lexicon
const DESCRIPTORS = new Set([...NOTES.values()].map((n) => fold(n.label || n)));
function lexiconItems(line) {
  const w = fold(line).replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter((x) => x.length > 1);
  if (w.length < 3 || w.length > 10) return null;
  const items = []; let hits = 0, loose = [];
  for (let i = 0; i < w.length;) {
    const two = i + 1 < w.length ? `${w[i]} ${w[i + 1]}` : '';
    const one = DESCRIPTORS.has(w[i]) ? w[i] : DESCRIPTORS.has(w[i].replace(/s$/, '')) ? w[i] : '';
    if (two && DESCRIPTORS.has(two)) { if (loose.length) items.push(loose.join(' ')); loose = []; items.push(two); hits++; i += 2; } else if (one) { if (loose.length) items.push(loose.join(' ')); loose = []; items.push(one); hits++; i++; } else { loose.push(w[i]); i++; }
  }
  if (loose.length) items.push(loose.join(' '));
  return hits >= 3 && hits / items.length >= 0.6 ? items : null;
}

// ---- numbers ----
// altitude in metres: one value, or the middle of a range
export function altitudeOf(s) {
  const t = String(s).replace(/(^|[\s\-–:])[|lI!](\d{3})(?!\d)/g, '$11$2').replace(/(\d)[.,'’ ](\d{3})(?!\d)/g, '$1$2');
  const m = /(\d{3,4})(?:\s*(?:-|–|—|to|a|à|bis|tot|~)\s*(\d{3,4}))?/i.exec(t);
  if (!m) return null;
  const a = +m[1], b = m[2] ? +m[2] : a;
  if (a < 200 || a > 3200 || b < 200 || b > 3200) return null;
  return { value: Math.round((a + b) / 2), range: m[2] && a !== b ? [Math.min(a, b), Math.max(a, b)] : null };
}
const MONTHS = [
  'jan|janv|janvier|january|januar|januari|enero|ene|gennaio', 'feb|fev|fevr|fevrier|february|februar|februari|febrero|febbraio',
  'mar|mars|march|marz|maart|marzo', 'apr|avr|avril|april|abril|aprile', 'may|mai|mei|mayo|maggio', 'jun|juin|june|juni|junio|giugno',
  'jul|juil|juillet|july|juli|julio|luglio', 'aug|aout|august|augustus|agosto', 'sep|sept|septembre|september|septiembre|settembre',
  'oct|okt|octobre|october|oktober|octubre|ottobre', 'nov|novembre|november|noviembre', 'dec|dez|decembre|december|dezember|diciembre|dicembre',
];
const MONTH_RE = MONTHS.join('|');
const MONTH_OF = (w) => MONTHS.findIndex((m) => m.split('|').includes(w)) + 1;
const pad = (n) => String(n).padStart(2, '0');
function mkDate(y, m, d) {
  if (y < 100) y += 2000;
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : null;
}
// the first date in a piece of text, as YYYY-MM-DD (day before month, as on European bags)
export function dateOf(s) {
  const f = fold(s);
  let m;
  if ((m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(f))) return mkDate(+m[1], +m[2], +m[3]);
  if ((m = new RegExp(`(\\d{1,2})(?:er|st|nd|rd|th)?\\.?\\s+(${MONTH_RE})\\.?,?\\s+(\\d{4})`).exec(f))) return mkDate(+m[3], MONTH_OF(m[2]), +m[1]);
  if ((m = new RegExp(`(${MONTH_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})`).exec(f))) return mkDate(+m[3], MONTH_OF(m[1]), +m[2]);
  if ((m = /(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4}|\d{2})(?!\d)/.exec(f))) {
    const a = +m[1], b = +m[2];
    return a <= 12 && b > 12 ? mkDate(+m[3], a, b) : mkDate(+m[3], b, a);
  }
  return null;
}

// ---- lines ----
const ARROWS = /[→⟶➔➝➞⇒►▶]|-+>|=+>/g;
const letters = (s) => (s.match(/\p{L}/gu) || []).length;
const isCjk = (s) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(s) && letters(s.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, '')) < 3;
// OCR leaves stray marks from the bag's texture; a line with too few real words is noise
function isNoise(s) {
  if (letters(s) < 3) return true;
  const toks = s.split(/\s+/).filter((t) => t && !/^[-–—|/•:;,.→]+$/.test(t));
  if (!toks.length) return true;
  const good = toks.filter((t) => /^[(\[#"'«]?[\p{L}\d][\p{L}\d'’.\-&/#+]*[)\]"'».,:;!?]*$/u.test(t));
  // stray pairs of letters ("pS", "EE", "Ee") are what OCR makes of a bag's texture
  const crumbs = toks.filter((t) => { const w = t.replace(/[^\p{L}\d]/gu, ''); return w && (w.length <= 2 || /^(\p{L})\1\1$/u.test(w)) && !/\d/.test(w) && !['AA', 'AB', 'PB', 'de', 'la', 'el', 'y', 'of', 'El', 'La', 'Le', 'De', 'Du', 'Lot', '&'].includes(w || t); });
  return good.length / toks.length < 0.7 || crumbs.length / toks.length > 0.4 || !toks.some((t) => /\p{L}{4,}/u.test(t));
}
const JUNK_LINE = /flavou?r|best before|degassing|\bday \d|semaines|weeks|optimal tasting|evolution aromatique|how to brew|scan me|www\.|https?:|@|instagram|torrefie (filtre|espresso|omni)|filter roast|espresso roast|omni ?roast|for filter|pour filtre|cafe en grains|coffee beans|ingredients?|net weight|poids net|\b(since|depuis|seit|desde|sinds) (19|20)\d\d\b|\bsharing stories\b/;
const RADAR_WORDS = /^(?:acidity|sweetness|intensity|body|fermented|umami|chocolate ?& ?cacao|caramel|nuts|spices|tea-like|stone fruits?|tropical fruits?|citrus fruits?|berries|floral|bitterness|aftertaste|balance|clean cup|[\s\d|/]+)$/;
const ADDRESS = /\b(rue|street|st\.|avenue|av\.|road|rd\.|straat|strasse|strase|chaussee|boulevard|bd|place|plein|weg|lane|via|calle|laan)\b/;

// OCR crumbs at either end of a value: a lone letter, or two letters that aren't a word ("fa", "Ee,", "Ls")
const CRUMB = /^(?:[^\p{L}\p{N}#]+|\p{Ll}{1,2}[^\p{L}\p{N}]*|\p{Lu}\p{Ll}?[^\p{L}\p{N}.]*|\p{Lu}(?=\s))$/u;
const KEEP = new Set(['de', 'la', 'el', 'y', 'of', 'da', 'do', 'du', 'le', 'El', 'La', 'Le', 'De', 'Da', 'Do', 'Du', 'AA', 'AB', 'PB', 'O.']);
function trimCrumbs(v) {
  const t = v.split(/\s+/).filter(Boolean);
  while (t.length > 1 && CRUMB.test(t[t.length - 1]) && !['AA', 'AB', 'PB'].includes(t[t.length - 1]) && !/^\p{Lu}\.$/u.test(t[t.length - 1])) t.pop();
  while (t.length > 1 && CRUMB.test(t[0]) && !KEEP.has(t[0])) t.shift();
  return t.join(' ');
}
function cleanValue(v) {
  const c = v.replace(ARROWS, ' ').replace(/^[\s:=>\-–—|~+.,;_*»›]+/, '').replace(/[\s|;=~:'"‘’,_*«‹-]+$/, '').replace(/\s+/g, ' ').trim();
  const t = trimCrumbs(c).replace(/[\s|;=~:'"‘’,_*«‹-]+$/, '').replace(/\b(\d{3,})(\s+\1\b)+/g, '$1');
  return CRUMB.test(t) || /^(de|la|el|y|of|da|do|du|le|et|en)$/i.test(t) ? '' : t;
}

// Finds the labels in one line. Returns [{field, start, end}] (end = where the value starts).
function labelsIn(line, f, table = false) {
  // a little OCR noise may come before the first label: symbols, or one or two letters
  const lead = (/^(?:[^\p{L}\p{N}]+|(?:\p{L}{1,2}|\p{Ll}{3})(?=[^\p{L}])[^\p{L}\p{N}]*)*/u.exec(line) || [''])[0].length;
  const cands = [];
  for (const L of LABEL_RE) {
    L.re.lastIndex = 0;
    let m;
    while ((m = L.re.exec(f))) {
      const at = m.index + m[0].indexOf(m[1]);
      cands.push({ ...L, at, end: at + m[1].length });
      L.re.lastIndex = at + 1;
    }
  }
  // longest first, so "washing station" beats "station" and "notes de dégustation" beats "notes"
  cands.sort((x, y) => (y.end - y.at) - (x.end - x.at) || x.at - y.at);
  const chosen = [];
  for (const c of cands) if (!chosen.some((x) => c.at < x.end && c.end > x.at)) chosen.push(c);
  chosen.sort((x, y) => x.at - y.at);
  const found = [];
  for (const c of chosen) {
    const { at, end } = c, before = f.slice(0, at), word = line.slice(at, end);
    if (NOT_A_LABEL.test(f.slice(at))) continue;
    if (c.field === 'producer' && /(washing|wet|de|coffee)\s*$/.test(before)) continue;
    const prev = found[found.length - 1];
    const grouped = prev && /^[\s/|&:]*$/.test(line.slice(prev.end, at)); // "Région / Region", "VARIÉTÉ/ RÉGION/ ALTITUDE"
    const atStart = at <= lead || grouped;
    const afterSep = /^\s*(?:[:：→>=]|-+>|\s{2,}|\t|$)/.test(f.slice(end)) || /^\s*\/\s*\p{L}/u.test(line.slice(end)) || /^[\s/]*$/.test(f.slice(end));
    const capital = /^\p{Lu}/u.test(word);
    if (c.startOnly && at > lead) continue;
    if (!atStart) {
      // in the middle of a line a label must look like one: a capital letter, after a value
      const midOk = c.anywhere ? capital || afterSep : capital && found.length && /[\p{L}\d.)]\s*$/u.test(line.slice(0, at));
      if (!midOk) {
        // a table that prints the value first: "1,450 masl ALTITUDE", "Washed PROCESS ACIDITY Lemon".
        // The label is in capitals after a value that isn't, and nothing but another label follows it;
        // once two lines read like that (table), what follows may be anything, such as a second column.
        const next = chosen[chosen.indexOf(c) + 1];
        const pre = line.slice(found.length ? found[found.length - 1].end : 0, at);
        const last = pre.trim().split(/\s+/).pop() || ''; // "SÉCHAGE ALTITUDE" is a row of headings
        const valueFirst = !found.length && word === word.toUpperCase() && letters(word) >= 4 && /[\p{Ll}\d]/u.test(last) && letters(pre) >= 2
          && (table || !cleanValue(line.slice(end)) || (next && /^\s+$/.test(line.slice(end, next.at)) && line.slice(next.at, next.end) === line.slice(next.at, next.end).toUpperCase()));
        if (!valueFirst) continue;
        found.push({ field: c.field, start: at, end, valueFirst: true, soft: c.soft });
        continue;
      }
    } else if (!c.bare && !afterSep) continue;
    found.push({ field: c.field, start: at, end, soft: c.soft });
  }
  return found;
}

// Splits the label text into [{fields:[…], value}] pairs, plus lines with no label at all.
function scan(lines) {
  const items = [];
  const table = lines.filter((l) => labelsIn(l, fold(l))[0]?.valueFirst).length >= 2 || lines.filter((l) => labelsIn(l, fold(l), true)[0]?.valueFirst).length >= 2;
  for (const line of lines) {
    const f = fold(line);
    const labs = labelsIn(line, f, table);
    if (!labs.length) { items.push({ text: line }); continue; }
    const soft = labs.every((l) => l.soft);
    const pre = line.slice(0, labs[0].start);
    if (labs[0].valueFirst) {
      const f0 = labs.shift().field;
      const v = cleanValue(pre);
      items.push({ fields: [f0], value: f0 === 'altitude' ? pre.replace(ARROWS, ' ').trim() : v, line, valueFirst: true, soft });
      if (!labs.length) continue;
    } else if (letters(pre) >= 3 && !isNoise(pre)) items.push({ text: cleanValue(pre), partial: true });
    // group labels that sit next to each other ("Région / Region:", "VARIÉTÉ/ RÉGION/ ALTITUDE")
    const groups = [];
    for (const l of labs) {
      const g = groups[groups.length - 1];
      if (g && /^[\s/|&:]*$/.test(line.slice(g.end, l.start))) { g.fields.push(l.field); g.end = l.end; } else groups.push({ fields: [l.field], start: l.start, end: l.end });
    }
    groups.forEach((g, i) => {
      const rawValue = line.slice(g.end, i + 1 < groups.length ? groups[i + 1].start : line.length);
      if (!rawValue.trim() && items[items.length - 1]?.valueFirst && items[items.length - 1].line === line) return; // "… TRADE BALANCE" with its value lost
      const value = cleanValue(rawValue);
      const fields = [...new Set(g.fields)];
      items.push({ fields, value: fields.includes('altitude') && fields.length === 1 ? rawValue.replace(ARROWS, ' ').trim() : value, combined: fields.length > 1, line, only: groups.length === 1 && !letters(pre), soft });
    });
  }
  return items;
}

/**
 * parseBag(text, { roasters }) → { fields, guessed, ranges }
 * fields: roaster, name, origin, region, producer, variety, process, altitude, roastDate, roasterNotes
 * guessed: names of fields that came from a weaker clue (no label), to be shown as such
 */
export function parseBag(text, { roasters = [], today = new Date() } = {}) {
  const raw = String(text || '').normalize('NFC').replace(/\r/g, '').replace(ARROWS, ' → ').slice(0, 20000);
  const lines = raw.split('\n').map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim()).filter((l) => l && !isCjk(l));
  const items = scan(lines);
  const got = { origin: [], region: [], producer: [], variety: [], process: [], altitude: [], roastDate: [], roasterNotes: [] };
  const guessed = new Set();
  const pending = []; // labels that wait for their value on the next lines: [{fields, parts:[]}]
  let firstLabel = -1;
  const take = (fields, value) => {
    if (fields.length === 1) { if (fields[0] && value) got[fields[0]].push(value); return; }
    const parts = value.split(/\s*\/\s*/);
    fields.forEach((fl, i) => { if (fl && parts[i]) got[fl].push(i === fields.length - 1 ? parts.slice(i).join('/') : parts[i]); });
  };
  items.forEach((it, idx) => {
    if (it.fields) {
      if (firstLabel < 0 && !it.soft) firstLabel = idx;
      const head = pending[0];
      // "Ferme Alasitas" right after a FERME heading is the rest of its value, not a new label
      if (head && head.fields.length === 1 && head.parts.length && it.only && it.fields.length === 1 && it.fields[0] === head.fields[0]) {
        head.parts.push(cleanValue(it.line));
        return;
      }
      flush();
      if (it.value) take(it.fields, it.value);
      else pending.push({ fields: it.fields, parts: [] });
      return;
    }
    if (!pending.length) return;
    const t = cleanValue(it.text);
    if (!t || isNoise(t)) return;
    const head = pending[0];
    head.parts.push(t);
    const need = head.fields.length;
    const have = head.parts.join(' ').split('/').filter((x) => x.trim()).length;
    if (pending.length > 1 && need === 1) { take(head.fields, head.parts.join(' ')); pending.shift(); } else if (need > 1 && have >= need) { take(head.fields, head.parts.join(' ')); pending.shift(); }
  });
  flush();
  function flush() { while (pending.length) { const p = pending.shift(); if (p.parts.length) take(p.fields, p.parts.join(' ')); } }

  const out = {};
  // origin: "COSTA RICA - TARRAZÚ" gives the country and, if no region label, the region
  for (const v of got.origin) {
    const c = findCountry(v);
    if (c && !out.origin) {
      out.origin = c.country;
      const rest = cleanValue(v.slice(0, c.at) + ' ' + v.slice(c.end)).replace(/^[,\s–-]+|[,\s–-]+$/g, '');
      if (rest && letters(rest) >= 3 && !got.region.length) out.region = tidy(rest);
    }
  }
  if (!out.origin && got.origin[0] && letters(got.origin[0]) >= 3) out.origin = tidy(got.origin[0]);
  if (got.region.length) out.region = tidy([...new Set(got.region)].join(', '));
  const prod = [];
  for (const v of got.producer.map(tidy)) if (v && !prod.some((p) => fold(p).includes(fold(v)) || fold(v).includes(fold(p)))) prod.push(v);
  if (prod.length) out.producer = prod.join(', ');
  if (got.variety.length) out.variety = varietyOf(got.variety.join(', '));
  for (const v of got.process) { const p = processOf(v); if (p) { out.process = p; break; } }
  for (const v of got.altitude) { const a = altitudeOf(v); if (a) { out.altitude = a.value; out.altitudeRange = a.range; break; } }
  const recent = (d) => { if (!d) return null; const t = Date.parse(d); return t <= today.getTime() + 7 * 864e5 && t >= today.getTime() - 3 * 365 * 864e5 ? d : null; };
  for (const v of got.roastDate) { const d = recent(dateOf(v)); if (d) { out.roastDate = d; break; } }
  if (got.roasterNotes.length) out.roasterNotes = notesOf(got.roasterNotes[0]);

  // ---- clues without a label ----
  const free = items.filter((it) => it.text != null).map((it) => it.text);
  // a line of three or more short words separated by | or / is the roaster's tasting notes
  if (!out.roasterNotes) {
    const n = free.find((l) => { const f = fold(l); if (/\d/.test(l) || JUNK_LINE.test(f) || ADDRESS.test(f)) return false; const p = l.split(/\s*[|/•·]\s*/).filter((x) => letters(x) >= 3); return p.length >= 3 && p.every((x) => x.split(/\s+/).length <= 3); });
    if (n) out.roasterNotes = notesOf(n);
  }
  if (!out.roasterNotes) {
    for (const l of free) {
      if (/\d/.test(l) || JUNK_LINE.test(fold(l))) continue;
      const items2 = lexiconItems(l);
      if (items2) { out.roasterNotes = notesOf(items2.join(', ')); guessed.add('roasterNotes'); break; }
    }
  }
  // roaster: a known name anywhere (your own roasters first), else the name on the address line
  const known = [...new Set([...roasters, ...ROASTERS.map(([r]) => r)])].filter(Boolean).sort((a, b) => b.length - a.length);
  const all = fold(lines.join('\n'));
  const hit = known.find((r) => new RegExp(`(?:^|[^a-z0-9])${fold(r).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^a-z0-9])`).test(all));
  if (hit) out.roaster = hit;
  else {
    const addr = lines.find((l) => ADDRESS.test(fold(l)) && /\b\d{4,5}\b/.test(l));
    const who = addr && cleanValue(addr.split(/\s+[-–—|,]\s+|,\s*/)[0]);
    if (who && letters(who) >= 3 && who.length <= 40 && !/\d/.test(who) && !ADDRESS.test(fold(who))) { out.roaster = tidy(who); guessed.add('roaster'); }
  }
  // the coffee's name: the line or two just above the label table
  const before = (firstLabel < 0 ? items : items.slice(0, firstLabel)).filter((it) => it.text != null && !it.partial).map((it) => it.text);
  const isTitle = (l) => {
    const f = fold(l);
    if (isNoise(l) || JUNK_LINE.test(f) || RADAR_WORDS.test(f.replace(/[^a-z&\- ]/g, ' ').replace(/\s+/g, ' ').trim()) || ADDRESS.test(f)) return false;
    if (hit && fold(l).replace(/[^a-z0-9& ]/g, '').trim() === fold(hit).replace(/[^a-z0-9& ]/g, '').trim()) return false;
    if (l.split(/\s*[|/•]\s*/).length >= 3 || dateOf(l)) return false; // a notes line, a date
    return letters(l) >= 4;
  };
  let block = [];
  for (let i = before.length - 1; i >= 0; i--) {
    if (isTitle(before[i])) block.unshift(before[i]);
    else if (block.length) break;
    if (block.length === 2) break;
  }
  // "ECUADOR PACAMARA WX" over "FINCA CRUZ LOMA GALO MORALES": the farm line names the producer
  const FARM = /^(?:finca|hacienda|fazenda|(?:farm|estate|ferme|domaine|sitio|quinta)\s)/; // OCR may glue "FINCACRUZLOMA"
  if (block.length === 2 && FARM.test(fold(block[1])) && !FARM.test(fold(block[0]))) {
    const farm = cleanValue(block.pop()).replace(/\s+\d$/, '');
    if (!out.producer && letters(farm) >= 6) { out.producer = tidy(farm); guessed.add('producer'); }
  }
  let name = block.map((l) => cleanValue(l)).join(' ');
  if (name) {
    const c = findCountry(name);
    // "Bolivie - Los Rodriguez [Geisha Washed Lot 4]", "KENYA – RUERA PB – LOT #031", "ECUADOR PACAMARA WX"
    const sep = /^\s*[-–—:|,]/.test(name.slice(c?.end));
    if (c && !/\p{L}{4,}/u.test(name.slice(0, c.at)) && (sep || (c.at <= 1 && /^\s+\p{L}{3,}/u.test(name.slice(c.end)) && (!out.origin || out.origin === c.country)))) {
      if (!out.origin) out.origin = c.country;
      name = name.slice(c.end).replace(/^\s*[-–—:|,]\s*/, '');
    }
    out.name = tidy(name);
  } else if (out.producer) {
    const n = out.producer.split(/,\s*/)[0].replace(/\b(washing station|wet mill|station de lavage|estate|farm|finca|hacienda|cooperative|coop)\b/gi, '').replace(/\s+/g, ' ').trim();
    if (letters(n) >= 3) { out.name = n; guessed.add('name'); }
  }
  // fall back on the whole text for what still has no label
  const body = lines.filter((l) => !isNoise(l) && !ADDRESS.test(fold(l)));
  if (!out.origin) { for (const l of body) { const c = findCountry(l); if (c) { out.origin = c.country; guessed.add('origin'); break; } } }
  if (!out.process) { const p = processOf(out.name || '') || body.map(processOf).find(Boolean); if (p) { out.process = p; if (!processOf(out.name || '')) guessed.add('process'); } }
  if (!out.variety) {
    const words = (out.name || '') + '\n' + body.join('\n');
    const v = Object.keys(VARIETY_OF).filter((k) => k.length >= 4 && !/^\d/.test(k)).find((k) => new RegExp(`(?:^|[^a-z0-9])${k}(?=$|[^a-z0-9])`).test(fold(words).replace(/[-.]/g, '')));
    if (v) { out.variety = VARIETY_OF[v]; guessed.add('variety'); }
  }
  if (out.altitude == null) {
    const l = body.find((x) => /\d[.,']?\d{3}\s*(?:[-–—]\s*\d[.,']?\d{3}\s*)?(?:m\b|mas[l1!|i]?\b|m\.?a\.?s\.?l|m\.?s\.?n\.?m|msnm|meters|metres|metros)|\b\d{3}\s*(?:m\b|masl\b)/i.test(x));
    const a = l && altitudeOf(l);
    if (a) { out.altitude = a.value; out.altitudeRange = a.range; guessed.add('altitude'); }
  }
  if (!out.roastDate) {
    const ds = lines.filter((l) => !/dluo|ddm|best|before|avant|degass|harvest|recolte|crop|picked|arrived|until|use by|mhd|tht|exp/.test(fold(l))).map(dateOf).map(recent).filter(Boolean);
    if (ds.length === 1) { out.roastDate = ds[0]; guessed.add('roastDate'); }
  }
  for (const k of Object.keys(out)) if (out[k] === '' || out[k] == null) delete out[k];
  const ranges = out.altitudeRange ? { altitude: out.altitudeRange } : {};
  delete out.altitudeRange;
  return { fields: out, guessed: [...guessed].filter((k) => k in out), ranges };
}
