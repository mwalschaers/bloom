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
  ['roasterNotes', 'degustation', 0], // "Notes de dégustation :" with its first word lost; needs the colon
  ['roastLevel', 'roast level|roast degree|roast profile|roast style|degre de torrefaction|niveau de torrefaction|torrefaction|tueste|rostgrad|brandgraad', 1],
  [null, 'recolte|harvest|harvested|crop|cosecha|ernte|oogst|raccolto', 1],
  // cupping-sheet rows (Aroma, Acidity, Body …) and trade details, so their values don't spill into a neighbour
  // (soft: they don't mark the start of the label table, which the coffee's name sits above)
  [null, 'aroma|aromas|aftertaste|arriere-gout|acidity|acidite|body|balance|lot ?size|quality|trade', 1, 0, 0, 1],
  [null, 'dluo|ddm|best before|a consommer de preference avant le|use by|bbd|mhd|tht|degassing until|degazage|open after', 1, 1],
  [null, 'poids net|net weight|poids|weight|netto|peso neto|peso|net', 1],
  [null, 'ingredients|ingredienten|zutaten', 1],
  [null, 'screen size|grade|lot number|cupping score|score|sca score|importer|importateur|exporter|grind|mouture', 1],
  // Chinese, simplified and traditional (zh: in the middle of a line only as a word of its own, before a colon or a space)
  ['origin', '原产地|原產地|产地|產地|生产国|生產國|产国|產國|国家|國家', 1, 0, 0, 0, 1],
  ['region', '微产区|微產區|产区|產區|地区|地區|区域|區域', 1, 0, 0, 0, 1],
  ['producer', '处理厂|處理廠|处理站|處理站|水洗站|水洗厂|水洗廠|庄园|莊園|农场|農場|生产者|生產者|生产商|生產商|农户|農戶|种植者|種植者|合作社|咖啡农|咖啡農', 1, 0, 0, 0, 1],
  ['variety', '咖啡品种|咖啡品種|品种|品種|豆种|豆種|树种|樹種', 1, 0, 0, 0, 1],
  ['process', '处理方式|處理方式|处理工艺|處理工藝|处理法|處理法|加工方式|加工法|处理|處理|工艺|工藝', 1, 0, 0, 0, 1],
  ['altitude', '种植海拔|種植海拔|海拔高度|海拔', 1, 0, 0, 0, 1],
  ['roastLevel', '烘焙程度|烘焙度|焙度', 1, 0, 0, 0, 1],
  ['roastDate', '烘焙日期|烘焙日|烘焙时间|烘焙時間|焙炒日期|生产日期|生產日期', 1, 0, 0, 0, 1],
  ['roasterNotes', '风味描述|風味描述|风味特征|風味特徵|杯测风味|杯測風味|杯测笔记|杯測筆記|风味笔记|風味筆記|杯中风味|风味|風味|口感', 1, 0, 0, 0, 1],
  [null, '风味曲线|風味曲線|风味轮|風味輪|净含量|淨含量|净重|淨重|重量|保质期|保質期|批次|等级|等級|酸度|甜度|醇厚度|余韵|餘韻|平衡感|干净度|乾淨度|采收期|採收期|采收|採收|采摘|採摘|产季|產季|建议开袋日期|建議開袋日期|赏味期|賞味期|配料|储存方式|儲存方式|贮存|地址|电话|電話', 1, 0, 0, 1, 1],
];
// "Torréfié filtre" and the like are roast styles, not dates; "Lecho washing station" keeps its "station"
const NOT_A_LABEL = /^(torrefie (filtre|espresso|omni)|roast(ed)? for (filter|espresso)|filter roast|espresso roast|omni roast)/;
const LABEL_RE = LABELS.map(([field, words, bare, anywhere, startOnly, soft, zh]) => ({ field, bare: !!bare, anywhere: !!anywhere, startOnly: !!startOnly, soft: !!soft, zh: !!zh, re: new RegExp(`(?:^|[^a-z0-9])(${words})(?=$|[^a-z0-9])`, 'g') }));

// ---- Chinese text ----
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;
const hanCount = (s) => (String(s).match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
// OCR puts spaces between Chinese characters ("埃 塞 俄 比 亚", "帕 伊索 庄 园"): a lone character joins its
// neighbours; spaces between words of two or more characters ("古吉 罕贝拉") stay
function joinHan(l) {
  const toks = l.split(/ +/);
  const lead = (t) => (/^[\u3400-\u9fff\uf900-\ufaff]+/.exec(t) || [''])[0].length, tail = (t) => (/[\u3400-\u9fff\uf900-\ufaff]+$/.exec(t) || [''])[0].length;
  const out = [toks[0]];
  for (let i = 1; i < toks.length; i++) {
    const prev = out[out.length - 1], t = toks[i];
    if (tail(prev) && lead(t) && (tail(prev) === 1 || lead(t) === 1 || prev === tail(prev) && t.length === 1)) out[out.length - 1] = prev + t;
    else out.push(t);
  }
  return out.join(' ').replace(/\s*([：，、；])\s*/g, '$1').replace(/([\u3400-\u9fff\uf900-\ufaff])\s*:\s*/g, '$1：');
}

// ---- countries (the producing countries Considra knows, in several languages) ----
const COUNTRY_ALIASES = {
  Ethiopia: 'ethiopia|ethiopie|athiopien|etiopia|ethiopian|埃塞俄比亚|埃塞俄比亞|衣索比亚|衣索比亞|埃塞', Kenya: 'kenya|kenia|肯尼亚|肯尼亞|肯亚|肯亞', Rwanda: 'rwanda|ruanda|卢旺达|盧旺達|盧安達', Burundi: 'burundi|布隆迪|蒲隆地',
  Uganda: 'uganda|ouganda|乌干达|烏干達', Tanzania: 'tanzania|tanzanie|tansania|坦桑尼亚|坦桑尼亞|坦尚尼亞', 'DR Congo': 'dr congo|rd congo|drc|r\\.d\\. congo|congo|kongo|刚果|剛果',
  Malawi: 'malawi|马拉维|馬拉威', Zambia: 'zambia|zambie|sambia|赞比亚|贊比亞|尚比亞', Yemen: 'yemen|jemen|也门|也門|葉門', Colombia: 'colombia|colombie|kolumbien|哥伦比亚|哥倫比亞',
  Brazil: 'brazil|bresil|brasil|brasilien|brazilie|巴西', Peru: 'peru|perou|秘鲁|秘魯', Bolivia: 'bolivia|bolivie|bolivien|玻利维亚|玻利維亞', Ecuador: 'ecuador|equateur|厄瓜多尔|厄瓜多爾|厄瓜多',
  Panama: 'panama|巴拿马|巴拿馬', 'Costa Rica': 'costa rica|哥斯达黎加|哥斯大黎加|哥斯達黎加', Guatemala: 'guatemala|危地马拉|危地馬拉|瓜地马拉|瓜地馬拉', Honduras: 'honduras|洪都拉斯|宏都拉斯', 'El Salvador': 'el salvador|salvador|萨尔瓦多|薩爾瓦多',
  Nicaragua: 'nicaragua|尼加拉瓜', Mexico: 'mexico|mexique|mexiko|墨西哥', Jamaica: 'jamaica|jamaique|jamaika|牙买加|牙買加',
  'Dominican Republic': 'dominican republic|republique dominicaine|republica dominicana|dominikanische republik|多米尼加', 'Hawaii (USA)': 'hawaii|hawai|kona|夏威夷',
  Indonesia: 'indonesia|indonesie|indonesien|sumatra|sulawesi|印度尼西亚|印度尼西亞|印尼|苏门答腊|蘇門答臘|苏拉威西|蘇拉威西', 'Papua New Guinea': 'papua new guinea|papouasie-nouvelle-guinee|papouasie nouvelle guinee|papua-neuguinea|png|巴布亚新几内亚|巴布亞紐幾內亞',
  India: 'india|inde|indien|印度', China: 'china|chine|yunnan|中国|中國|云南|雲南|普洱', Taiwan: 'taiwan|台湾|台灣|臺灣|阿里山', Thailand: 'thailand|thailande|泰国|泰國', Myanmar: 'myanmar|birmanie|burma|缅甸|緬甸',
  Vietnam: 'vietnam|viet nam|越南', Laos: 'laos|老挝|老撾|寮國', Philippines: 'philippines|filipinas|philippinen|菲律宾|菲律賓', 'Timor-Leste': 'timor-leste|timor leste|east timor|timor oriental|timor|东帝汶|東帝汶',
};
const COUNTRY_LIST = Object.entries(COUNTRY_ALIASES).flatMap(([c, a]) => a.split('|').map((w) => [w, c])).sort((a, b) => b[0].length - a[0].length);
const COUNTRY_RE = new RegExp(`(?:^|[^a-z])(${COUNTRY_LIST.map(([w]) => w).join('|')})(?=$|[^a-z])`);
const COUNTRY_OF = Object.fromEntries(COUNTRY_LIST.map(([w, c]) => [w.replace(/\\/g, ''), c]));
// a Chinese country name misread by a character or two ("效塞俊比亚"), for a value under an origin label
const HAN_COUNTRIES = COUNTRY_LIST.filter(([w]) => HAN.test(w) && w.length >= 3);
function fuzzyCountry(s) {
  const t = (String(s).match(/[\u3400-\u9fff\uf900-\ufaff]+/g) || []).join('');
  let best = null;
  for (const [w, c] of HAN_COUNTRIES) {
    for (let i = 0; i + w.length <= t.length; i++) {
      let same = 0;
      for (let k = 0; k < w.length; k++) if (t[i + k] === w[k]) same++;
      const r = same / w.length;
      if (same >= 2 && r >= 0.6 && (!best || r > best.r)) best = { r, country: c };
    }
  }
  return best?.country || null;
}
export function findCountry(s) {
  const m = COUNTRY_RE.exec(fold(s));
  if (!m) return null;
  const at = m.index + m[0].indexOf(m[1]);
  return { country: COUNTRY_OF[m[1]] || COUNTRIES.find((c) => fold(c) === m[1]) || m[1], at, end: at + m[1].length };
}

// ---- processes: the first rule that matches wins, so the more specific ones come first ----
const PROCESS_RULES = [
  ['Co-fermented', /co-?ferment|co ferment|infused|infusion|共发酵|共發酵|水果发酵|水果發酵|果干发酵/],
  ['Carbonic maceration', /carbonic|maceration carbonique|maceracion carbonica|二氧化碳/],
  ['Anaerobic', /anaerob|\bana\.|\bana\b|anoxic|厌氧|厭氧|无氧|無氧/],
  ['Wet-hulled', /wet[- ]hulled|giling basah|湿刨|濕刨/],
  ['Honey', /honey|\bmiel\b|pulped natural|semi[- ]lave|蜜处理|蜜處理|红蜜|紅蜜|黄蜜|黃蜜|黑蜜|白蜜|半水洗|半日晒|半日曬/],
  ['Natural', /natural|\bnature\b|naturel|natuurlijk|naturale|natur\b|dry process|sun[- ]dried|voie seche|日晒|日曬|自然处理|自然處理/],
  ['Washed', /washed|\blavee?s?\b|lavado|lavato|gewaschen|gewassen|wet process|voie humide|水洗|湿法|濕法/],
  ['Experimental', /experimental|thermal shock|koji|yeast|levure|酵母|热冲击|熱衝擊/],
];
export function processOf(s) {
  const f = fold(s);
  return PROCESS_RULES.find(([, re]) => re.test(f))?.[0] || '';
}

// ---- roast levels (the app's: Ultra-light, Light, Medium-light, Medium, Medium-dark, Dark); the more specific first ----
const ROAST_RULES = [
  ['Ultra-light', /ultra[- ]?light|extra[- ]?light|very light|super light|nordic|tres claire|极浅|極淺|超浅|超淺/],
  ['Medium-light', /medium[- ]light|light[- ]medium|light to medium|claire a moyenne|moyenne claire|medio claro|中浅|中淺|浅中|淺中/],
  ['Medium-dark', /medium[- ]dark|dark[- ]medium|full city|moyenne a foncee|moyenne foncee|中深|深中/],
  ['Light', /\blight\b|\bclaire?s?\b|\bblonde?\b|\bclaro\b|\bhell\b|\blicht\b|浅|淺/],
  ['Medium', /\bmedium\b|\bmoyenne?\b|\bmedio\b|\bmittel\b|中度|中烘|中焙/],
  ['Dark', /\bdark\b|\bfoncee?\b|\bdunkel\b|\boscuro\b|french roast|italian roast|深/],
];
export function roastLevelOf(s) {
  const f = fold(s);
  return ROAST_RULES.find(([, re]) => re.test(f))?.[0] || '';
}
// a roast level written without a label: "light roast", "torréfaction claire", "极浅烘" (not "light body")
const ROAST_PHRASE = /\b((?:ultra|extra|very|super)[- ]?light|medium[- ]light|light[- ]medium|medium[- ]dark|light|medium|dark|nordic)\s+roast(?:ed|ing)?\b|\btorrefaction\s+(tres claire|claire|moyenne|foncee)\b|(极浅|極淺|超浅|超淺|中浅|中淺|浅中|淺中|中深|浅|淺|中|深)度?(?:烘焙|烘|焙)/;

// ---- varieties ----
const vkey = (s) => fold(s).replace(/[\s\-–.]/g, '');
const VARIETY_OF = Object.fromEntries(VARIETIES.filter((v) => !v.includes(',')).map((v) => [vkey(v), v]));
const HAN_VARIETIES = {
  Gesha: '瑰夏|藝伎|艺伎|艺妓|藝妓|给夏|吉夏', Bourbon: '波旁', 'Red Bourbon': '红波旁|紅波旁', 'Yellow Bourbon': '黄波旁|黃波旁',
  'Pink Bourbon': '粉红波旁|粉紅波旁|粉波旁', Typica: '铁皮卡|鐵皮卡|铁比卡|鐵比卡|帝比卡|蒂皮卡|铁毕卡', Caturra: '卡杜拉|卡圖拉', 'Catuaí': '卡杜艾|卡圖艾|卡图艾',
  'Mundo Novo': '新世界', Pacamara: '帕卡马拉|帕卡瑪拉', Pacas: '帕卡斯', Maragogype: '象豆|马拉戈吉佩|馬拉戈吉佩', 'Ruiru 11': '鲁伊鲁11|魯伊魯11',
  Batian: '巴蒂安', Castillo: '卡斯蒂略|卡斯提优|卡斯提優', Sidra: '希爪|席德拉|西德拉|希德拉', Mokka: '摩卡', Laurina: '劳瑞娜|勞瑞娜|尖身波旁',
  Heirloom: '原生种|原生種|埃塞俄比亚原生种|埃塞俄比亞原生種|地方种|地方種|原生品种|原生品種', Catimor: '卡蒂姆', Sarchimor: '萨奇莫|薩奇莫', 'Wush Wush': '沃什沃什', Java: '爪哇',
};
for (const [v, zh] of Object.entries(HAN_VARIETIES)) if (VARIETIES.includes(v)) for (const w of zh.split('|')) VARIETY_OF[vkey(w)] = v;
Object.assign(VARIETY_OF, { geisha: 'Gesha', gesha: 'Gesha', catuai: 'Catuaí', bourbonrose: 'Pink Bourbon', rosebourbon: 'Pink Bourbon', mocha: 'Mokka', ruiru: 'Ruiru 11', ethiopianheirloom: 'Heirloom', heirlooms: 'Heirloom' });
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function normVariety(part) {
  const p = part.trim().replace(/\s+/g, ' ');
  if (!p) return '';
  const k = vkey(p);
  if (VARIETY_OF[k]) return VARIETY_OF[k];
  if (k.length >= 5 && /^[a-z]+$/.test(k)) { // one letter misread: "beisha"
    const near = Object.keys(VARIETY_OF).filter((v) => /^[a-z]+$/.test(v) && Math.abs(v.length - k.length) <= 1 && editDistance(v, k) === 1);
    if (near.length && new Set(near.map((v) => VARIETY_OF[v])).size === 1) return VARIETY_OF[near[0]];
  }
  if (HAN.test(p)) { // "瑰夏 Gesha", "原生种 Heirloom": one variety written twice
    const hits = [...new Set(p.split(/\s+/).map((t) => VARIETY_OF[vkey(t)]).filter(Boolean))];
    if (hits.length === 1) return hits[0];
  }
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
  const parts = s.split(/\s*(?:,|\/|&|\+|;|、|，|；|\band\b|\bet\b|\by\b|\s[-–—]\s)\s*/i).filter(Boolean);
  return [...new Set(parts.map(normVariety).filter(Boolean))].join(', ');
}

// ---- tidying words ----
const KEEP_UPPER = new Set(['AA', 'AB', 'AAA', 'PB', 'SL', 'TOP', 'USA', 'DRC', 'RD', 'CWS', 'PNG', 'CM', 'II', 'III', 'IV', 'XO', 'EP', 'FW', 'SHB', 'SHG', 'HB', 'EAP', 'KR']);
const SMALL = new Set(['de', 'la', 'el', 'del', 'los', 'las', 'y', 'of', 'and', 'the', 'du', 'des', 'le', 'les', 'di', 'da', 'do', 'dos', 'das', 'et', 'en', 'van', 'von', 'der', 'e']);
// Title Case for text printed in capitals; anything already in mixed case is left alone
export function titleCase(s) {
  if (/[a-zà-ÿ]/.test(s)) return s;
  const parts = s.split(/(\s+)/);
  return parts.map((w, i) => {
    if (/^\s+$/.test(w) || /\d/.test(w)) return w;
    if (KEEP_UPPER.has(w.replace(/[^A-Z]/g, ''))) return w;
    if (/^[B-DF-HJ-NP-TV-XZ]{2,3}$/.test(w)) return w; // a code with no vowel, such as WX or SHB
    if (w === 'COE') return 'CoE';
    const low = w.toLowerCase();
    // Spanish articles start a name ("Hacienda La Esmeralda", "Finca El Jardin"), except after de ("Finca de la Paz")
    if (i > 0 && /^(la|el|los|las)$/.test(low) && !/^(de|del)$/i.test(parts[i - 2] || '')) return low[0].toUpperCase() + low.slice(1);
    if (i > 0 && SMALL.has(low)) return low;
    return low.replace(/(^|[-'’(\[/])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  }).join('');
}
const dashes = (s) => s.replace(/\s+[-–—]\s+/g, ' – ');
const tidy = (s) => dashes(titleCase(s.replace(/\s+/g, ' ').trim()));
// "VIOLET | BLUEBERRY | MANGO" → "Violet, blueberry, mango"
function notesOf(s) {
  // Chinese notes stay Chinese, one after the other with 、
  if (hanCount(s) >= 2 && hanCount(s) >= letters(s) / 2) return s.split(/\s*(?:\||\/|•|·|;|,|、|，|；|\s)\s*/).map((x) => x.trim()).filter(Boolean).join('、');
  const t = s.replace(/\s*(?:\||\/|•|·|;|,)\s*/g, ', ').replace(/\s+/g, ' ').replace(/^[,\s]+|[,\s.]+$/g, '');
  const low = t.toLowerCase();
  return low.charAt(0).toUpperCase() + low.slice(1);
}

// a line like "VIOLET BLUEBERRY MANGO" (the separators lost by OCR): split it with the flavour lexicon
const DESCRIPTORS = new Set([...NOTES.values()].map((n) => fold(n.label || n)));
// words that go with the descriptor next to them: "white peach", "oolong tea", "orange blossom"
const NOTE_BEFORE = new Set(['white', 'black', 'green', 'red', 'yellow', 'pink', 'dark', 'ripe', 'dried', 'candied', 'fresh', 'wild', 'stone', 'blood', 'brown', 'cane', 'milk']);
const NOTE_AFTER = new Set(['tea', 'blossom', 'blossoms', 'flower', 'flowers', 'juice', 'jam', 'candy', 'syrup', 'sugar', 'pie', 'zest', 'peel', 'wine', 'honey']);
function lexiconItems(line) {
  const w = fold(line).replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter((x) => x.length > 1);
  if (w.length < 3 || w.length > 12) return null;
  const items = []; let hits = 0, loose = [];
  const flush = () => { if (loose.length) items.push(loose.join(' ')); loose = []; };
  for (let i = 0; i < w.length;) {
    const two = i + 1 < w.length ? `${w[i]} ${w[i + 1]}` : '';
    const one = DESCRIPTORS.has(w[i]) || DESCRIPTORS.has(w[i].replace(/s$/, ''));
    if (two && DESCRIPTORS.has(two)) { flush(); items.push(two); hits++; i += 2; }
    else if (one) {
      const pre = loose.length === 1 && NOTE_BEFORE.has(loose[0]) ? loose.pop() + ' ' : '';
      flush(); items.push(pre + w[i]); hits++; i++;
      if (i < w.length && NOTE_AFTER.has(w[i]) && !DESCRIPTORS.has(w[i])) { items[items.length - 1] += ' ' + w[i]; i++; }
    } else { loose.push(w[i]); i++; }
  }
  flush();
  return hits >= 3 && hits / items.length >= 0.6 ? items : null;
}

// ---- numbers ----
// altitude in metres: one value, or the middle of a range
export function altitudeOf(s) {
  const t = String(s).replace(/(^|[\s\-–:])[|lI!](\d{3})(?!\d)/g, '$11$2').replace(/(\d)[.,'’ ](\d{3})(?!\d)/g, '$1$2');
  const m = /(\d{3,4})(?:\s*(?:-|–|—|to|a|à|bis|tot|~|～|至|到)\s*(\d{3,4}))?/i.exec(t);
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
  if ((m = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})/.exec(f))) return mkDate(+m[1], +m[2], +m[3]); // 2026年12月1日
  if ((m = /(\d{4})\s*[./]\s*(\d{1,2})\s*[./]\s*(\d{1,2})(?!\d)/.exec(f))) return mkDate(+m[1], +m[2], +m[3]); // 2026.12.01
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
  if (hanCount(s) >= 2 && hanCount(s) >= letters(s) / 2) return false; // Chinese: two characters make a word
  if (letters(s) < 3) return true;
  const toks = s.split(/\s+/).filter((t) => t && !/^[-–—|/•:;,.→]+$/.test(t));
  if (!toks.length) return true;
  const good = toks.filter((t) => /^[(\[#"'«+±~]?[\p{L}\d][\p{L}\d'’.\-&/#+°]*[)\]"'».,:;!?]*$/u.test(t));
  // stray pairs of letters ("pS", "EE", "Ee") are what OCR makes of a bag's texture
  const crumbs = toks.filter((t) => { const w = t.replace(/[^\p{L}\d]/gu, ''); return w && (w.length <= 2 || /^(\p{L})\1\1$/u.test(w)) && !/\d/.test(w) && !['AA', 'AB', 'PB', 'de', 'la', 'el', 'y', 'of', 'El', 'La', 'Le', 'De', 'Du', 'Lot', '&'].includes(w || t); });
  return good.length / toks.length < 0.7 || crumbs.length / toks.length > 0.4 || !toks.some((t) => /\p{L}{4,}|\d{3,}/u.test(t)); // "Omo/ +1900m" says something
}
const JUNK_LINE = /flavou?r|best before|degassing|\bday \d|semaines|weeks|optimal tasting|evolution aromatique|how to brew|scan me|www\.|https?:|@|instagram|torrefie (filtre|espresso|omni)|\bfiltre\b|filter roast|espresso roast|omni ?roast|for filter|pour filtre|cafe en grains|coffee beans|ingredients?|net weight|poids net|\b(since|depuis|seit|desde|sinds) (19|20)\d\d\b|\bsharing stories\b/;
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
  const c = v.replace(ARROWS, ' ').replace(/^[\s:=>\-–—|~+.,;_*»›：，；、。]+/, '').replace(/[\s|;=~:'"‘’,_*«‹\-：，；、。]+$/, '').replace(/\s+/g, ' ').trim();
  const t = trimCrumbs(c).replace(/[\s|;=~:'"‘’,_*«‹\-：，；、。]+$/, '').replace(/\b(\d{3,})(\s+\1\b)+/g, '$1');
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
    // "MOUNTAIN ROAST", "Espresso roast": a roast word ending a line with no date after it is a name
    if (!atStart && c.field === 'roastDate' && !/\d/.test(line.slice(end))) continue;
    if (!atStart && c.zh) {
      // "产地：埃塞俄比亚 产区：古吉", "国家 哥伦比亚 庄园 拉斯玛格丽塔": a word of its own, then a colon or a space
      if (/(?:^|[\s,，;；|/、])$/.test(line.slice(0, at)) && /^\s*(?:[:：]|\s)/.test(line.slice(end))) found.push({ field: c.field, start: at, end, soft: c.soft });
      continue;
    }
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

// a line such as "哥伦比亚 | 考卡 Cauca | 帕伊索庄园 Finca El Paraíso": its parts, when it has three or more
const BARS = /\s*[|¦•·]\s*|\s+[!Il1]\s+|\s+[!]/;
const barParts = (l) => { const p = l.split(BARS).map((x) => x.trim()).filter(Boolean); return p.length >= 3 ? p : null; };
const FARM_WORD = /\b(finca|hacienda|fazenda|estate|farm|ferme|domaine|sitio|quinta|washing station|station de lavage|lavadero)\b|庄园|莊園|农场|農場|处理站|處理站|水洗站|处理厂|處理廠/;

// words that make a Chinese line worth reading on a bilingual label
const HAN_HINT = new RegExp(LABELS.filter((L) => L[6] && L[0]).map((L) => L[1]).join('|') + '|' + COUNTRY_LIST.filter(([w]) => HAN.test(w)).map(([w]) => w).join('|'));

/**
 * parseBag(text, { roasters }) → { fields, guessed, ranges }
 * fields: roaster, name, origin, region, producer, variety, process, altitude, roastLevel, roastDate, roasterNotes
 * guessed: names of fields that came from a weaker clue (no label), to be shown as such
 */
export function parseBag(text, { roasters = [], today = new Date() } = {}) {
  const raw = String(text || '').normalize('NFC').replace(/\r/g, '').replace(ARROWS, ' → ').slice(0, 20000);
  const rawLines = raw.split('\n').map((l) => joinHan(l.replace(/[ \t\u00a0\u3000]+/g, ' ').trim())).filter(Boolean);
  // a mostly Chinese label keeps all its lines; on a bilingual one, Chinese lines count only when they hold a label or a name we know
  const zhLabel = hanCount(raw) >= 12 && hanCount(raw) >= letters(raw.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, '')) / 2;
  const onlyLabels = (l) => { const ls = labelsIn(l, fold(l)); if (!ls.length) return false; let rest = l; for (const x of [...ls].reverse()) rest = rest.slice(0, x.start) + rest.slice(x.end); return /^[\s/|&:]*$/.test(rest); };
  for (let i = 0; i + 1 < rawLines.length; i++) if (/\/\s*$/.test(rawLines[i]) && onlyLabels(rawLines[i]) && onlyLabels(rawLines[i + 1])) rawLines.splice(i, 2, rawLines[i] + ' ' + rawLines[i + 1]);
  const lines = rawLines.filter((l) => !isCjk(l) || zhLabel || HAN_HINT.test(l));
  const items = scan(lines);
  const got = { origin: [], region: [], producer: [], variety: [], process: [], altitude: [], roastLevel: [], roastDate: [], roasterNotes: [] };
  const guessed = new Set();
  const pending = []; // labels that wait for their value on the next lines: [{fields, parts:[]}]
  let firstLabel = -1;
  const take = (fields, value) => {
    if (fields.length === 1) { if (fields[0] && value) got[fields[0]].push(value); return; }
    const parts = value.split(/\s*\/\s*/);
    const real = parts.map((x) => x.trim()).filter((x) => letters(x) || /\d/.test(x));
    if (real.length < fields.filter(Boolean).length) {
      // a value went missing ("Embu County/ 00m" under VARIÉTÉ/ RÉGION/ ALTITUDE): place the rest by what they look like
      const left = fields.filter(Boolean);
      const put = (f, v) => { got[f].push(v); left.splice(left.indexOf(f), 1); };
      for (const v of real) {
        if (left.includes('altitude') && /\d{2,4}\s*(?:m\b|masl|米)|^\+?\d{3,4}$/i.test(v)) put('altitude', v);
        else if (left.includes('variety') && VARIETY_OF[vkey(v.split(/\s+/)[0])]) put('variety', v);
        else { const f = ['region', 'origin', 'producer', 'process', 'variety'].find((x) => left.includes(x)); if (f) put(f, v); }
      }
      return;
    }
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
  if (!out.origin) for (const v of got.origin) { const c = HAN.test(v) && fuzzyCountry(v); if (c) { out.origin = c; break; } }
  if (!out.origin && got.origin[0] && letters(got.origin[0]) >= 3) out.origin = tidy(got.origin[0]);
  // "Cañas Verdes, +1700 masl": the altitude written after the region
  got.region = got.region.map((v) => {
    const m = /[,;/–-]?\s*\+?\s*(\d[\d.,']*\s*(?:[-–]\s*\d[\d.,']*\s*)?(?:m\b|masl|m\.?a\.?s\.?l\.?|msnm|meters|metres|metros|米|mas[1!|i]?\b)\.?)\s*$/i.exec(v);
    if (!m || !/\p{L}{3,}/u.test(v.slice(0, m.index))) return v;
    if (!/mas[1!|i]?\.?$/i.test(m[1])) got.altitude.push(m[1]); // "+700 mas" was "+1700 masl": too doubtful to keep
    return v.slice(0, m.index).trim();
  });
  if (got.region.length) out.region = tidy([...new Set(got.region)].join(', '));
  const prod = [];
  for (const v of got.producer.map(tidy)) if (v && !prod.some((p) => fold(p).includes(fold(v)) || fold(v).includes(fold(p)))) prod.push(v);
  if (prod.length) out.producer = prod.join(', ');
  if (got.variety.length) out.variety = varietyOf(got.variety.join(', '));
  for (const v of got.process) { const p = processOf(v); if (p) { out.process = p; break; } }
  for (const v of got.altitude) { const a = altitudeOf(v); if (a) { out.altitude = a.value; out.altitudeRange = a.range; break; } }
  const recent = (d) => { if (!d) return null; const t = Date.parse(d); return t <= today.getTime() + 7 * 864e5 && t >= today.getTime() - 3 * 365 * 864e5 ? d : null; };
  for (const v of got.roastDate) { const d = recent(dateOf(v)); if (d) { out.roastDate = d; break; } }
  for (const v of [...got.roastLevel, ...got.roastDate.filter((x) => !dateOf(x))]) { const r = roastLevelOf(v); if (r) { out.roastLevel = r; break; } }
  const notes = got.roasterNotes.find((v) => !JUNK_LINE.test(fold(v))); // not "Optimal tasting window"
  if (notes) out.roasterNotes = notesOf(notes);

  // ---- clues without a label ----
  const free = items.filter((it) => it.text != null).map((it) => it.text);
  // a line of three or more short words separated by | or / is the roaster's tasting notes
  // (not one with a colon: "Traitement / Process: Lavé / Washed")
  if (!out.roasterNotes) {
    const n = free.find((l) => { const f = fold(l); if (/\d|[:：]/.test(l) || JUNK_LINE.test(f) || ADDRESS.test(f)) return false; const p = l.split(/\s*[|/•·]\s*/).filter((x) => letters(x) >= 3); return p.length >= 3 && p.every((x) => x.split(/\s+/).length <= 3); });
    if (n) out.roasterNotes = notesOf(n);
  }
  if (!out.roasterNotes) {
    for (const l of free) {
      if (/\d/.test(l) || JUNK_LINE.test(fold(l))) continue;
      const items2 = lexiconItems(l);
      if (items2) { out.roasterNotes = notesOf(items2.join(', ')); guessed.add('roasterNotes'); break; }
    }
  }
  // a column of short Chinese words ("白花 / 柑橘 / 红色莓果 / 柠檬蜂蜜") is the tasting notes
  if (!out.roasterNotes) {
    const short = (l) => /^[\u3400-\u9fff\uf900-\ufaff]{1,6}$/.test(l.replace(/\s+/g, ''));
    for (let i = 0; i + 2 < free.length; i++) {
      if (!short(free[i])) continue;
      let j = i; while (j < free.length && short(free[j])) j++;
      if (j - i >= 3) { out.roasterNotes = free.slice(i, j).map((l) => l.replace(/\s+/g, '')).join('、'); guessed.add('roasterNotes'); break; }
      i = j;
    }
  }
  // "Colombia | Cauca | Finca El Paraíso": country, then region, and the part that names a farm
  for (const l of free) {
    const parts = barParts(l);
    if (!parts) continue;
    const ci = parts.findIndex((x) => findCountry(x));
    if (ci < 0) continue;
    if (!out.origin) { out.origin = findCountry(parts[ci]).country; guessed.add('origin'); }
    const next = parts[ci + 1];
    if (!out.region && next && letters(next) >= 2 && !findCountry(next) && !FARM_WORD.test(fold(next)) && !/\d/.test(next)) { out.region = tidy(cleanValue(next)); guessed.add('region'); }
    const farm = parts.find((x, k) => k !== ci && FARM_WORD.test(fold(x)));
    if (!out.producer && farm) { out.producer = tidy(cleanValue(farm)); guessed.add('producer'); }
    break;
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
    if (isNoise(cleanValue(l)) || /[:：]/.test(l) || JUNK_LINE.test(f) || RADAR_WORDS.test(f.replace(/[^a-z&\- ]/g, ' ').replace(/\s+/g, ' ').trim()) || ADDRESS.test(f)) return false;
    // the roaster's name, maybe with "Coffee", "Roasters", "咖啡" after it
    if (hit && !fold(l).replace(fold(hit), ' ').replace(/\b(coffee|roasters?|roastery|roasting|co|company|cafe|caffe|kaffee|koffie|torrefacteurs?|torrefaction|brulerie)\b|咖啡|烘焙|[^a-z0-9\u3400-\u9fff]/g, '').trim()) return false;
    if (l.split(/\s*[|/•]\s*/).length >= 3 || barParts(l) || dateOf(l)) return false; // a notes line, a details line, a date
    return letters(l) >= 4;
  };
  let block = [];
  if (firstLabel >= 0) {
    for (let i = before.length - 1; i >= 0; i--) {
      if (isTitle(before[i])) block.unshift(before[i]);
      else if (block.length) break;
      if (block.length === 2) break;
    }
  } else {
    // no label at all: the name is at the top
    for (const l of before) {
      if (isTitle(l)) block.push(l);
      else if (block.length) break;
      if (block.length === 2) break;
    }
  }
  // "26新产季", "New crop": the season, not the name
  block = block.map((l) => l.replace(/^\s*(?:\d{2,4}\s*)?(?:新[产產]季|新豆|new crop|nouvelle recolte|nouvelle récolte)\s*/i, '')).filter((l) => letters(l) >= 2);
  // a brand line over the name ("山野咖啡 MOUNTAIN ROAST" over "埃塞俄比亚 花魁6.0 日晒") isn't part of it
  const BRAND = /\b(coffee|roasters?|roastery|roasting|cafe|caffe|kaffee|koffie|torrefacteurs?|brulerie)\b|咖啡|烘焙/;
  if (block.length === 2 && BRAND.test(fold(block[0])) && !BRAND.test(fold(block[1]))) block.shift();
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
    const rest = name.slice(c?.end);
    if (c && !/\p{L}{4,}/u.test(name.slice(0, c.at)) && (sep || (c.at <= 1 && (/^\s+\p{L}{3,}/u.test(rest) || (HAN.test(name.slice(c.at, c.end)) && /^\s*[\u3400-\u9fff\uf900-\ufaff]{2,}/.test(rest))) && (!out.origin || out.origin === c.country)))) {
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
    const v = Object.keys(VARIETY_OF).filter((k) => (k.length >= 4 || (HAN.test(k) && k.length >= 2)) && !/^\d/.test(k)).sort((a, b) => b.length - a.length).find((k) => new RegExp(`(?:^|[^a-z0-9])${k}(?=$|[^a-z0-9])`).test(fold(words).replace(/[-.]/g, '')));
    if (v) { out.variety = VARIETY_OF[v]; guessed.add('variety'); }
  }
  if (out.altitude == null) {
    const l = body.find((x) => /\d[.,']?\d{3}\s*(?:[-–—]\s*\d[.,']?\d{3}\s*)?(?:m\b|mas[l1!|i]?\b|m\.?a\.?s\.?l|m\.?s\.?n\.?m|msnm|meters|metres|metros|米|公尺)|\b\d{3}\s*(?:m\b|masl\b)/i.test(x));
    const a = l && altitudeOf(l);
    if (a) { out.altitude = a.value; out.altitudeRange = a.range; guessed.add('altitude'); }
  }
  if (!out.roastLevel) {
    for (const l of rawLines) { const m = ROAST_PHRASE.exec(fold(l)); const r = m && roastLevelOf(m[0]); if (r) { out.roastLevel = r; guessed.add('roastLevel'); break; } }
  }
  if (!out.roastDate) {
    const ds = lines.filter((l) => !/dluo|ddm|best|before|avant|degass|harvest|recolte|crop|picked|arrived|until|use by|mhd|tht|exp|采摘|採摘|采收|採收|产季|產季|到港|空运|空運|保质期|保質期|赏味|賞味|开袋|開袋/.test(fold(l))).map(dateOf).map(recent).filter(Boolean);
    if (ds.length === 1) { out.roastDate = ds[0]; guessed.add('roastDate'); }
  }
  for (const k of Object.keys(out)) if (out[k] === '' || out[k] == null) delete out[k];
  const ranges = out.altitudeRange ? { altitude: out.altitudeRange } : {};
  delete out.altitudeRange;
  return { fields: out, guessed: [...guessed].filter((k) => k in out), ranges };
}

/**
 * Two readings of the same label (the photo at two sizes): the first one's fields, plus the second one's
 * where the first has none. A value the first reading found is never replaced: on 13 test bags,
 * replacing its guesses with the second reading's labelled values added as many errors as it fixed.
 */
export function mergeBag(a, b) {
  if (!b) return a;
  const fields = { ...a.fields }, guessed = new Set(a.guessed), ranges = { ...a.ranges };
  for (const [k, v] of Object.entries(b.fields)) {
    if (fields[k] != null) continue;
    fields[k] = v;
    if (b.guessed.includes(k)) guessed.add(k);
    if (k === 'altitude' && b.ranges.altitude) ranges.altitude = b.ranges.altitude;
  }
  return { fields, guessed: [...guessed], ranges };
}

/**
 * The text of a photo from the reader's words and their positions: lines = [{ h, words: [{ t, x0, x1 }] }],
 * top to bottom. Two things plain text loses:
 * - a row of headings side by side with their values under them (\"PRODUCTEURS  MÉTHODE DE SÉCHAGE  VARIÉTÉ/ RÉGION/ ALTITUDE\"):
 *   the columns are written out one after the other, each heading over its own values;
 * - Chinese: no space between characters unless the label has a real gap.
 */
export function layoutText(lines) {
  const segs = (l) => {
    const out = [];
    l.words.forEach((w, i) => {
      const prev = l.words[i - 1], gap = prev ? w.x0 - prev.x1 : 0;
      if (!prev || gap > 1.6 * l.h) { out.push({ t: w.t, x0: w.x0, x1: w.x1 }); return; }
      const s = out[out.length - 1];
      s.t += (HAN.test(prev.t.slice(-1)) && HAN.test(w.t[0]) && gap < 0.45 * l.h ? '' : ' ') + w.t;
      s.x1 = w.x1;
    });
    return out;
  };
  const startsWithLabel = (t) => { const ls = labelsIn(t, fold(t)); return ls.length && ls[0].start <= 1 && ls[0].field !== 'roastDate'; };
  // stray marks next to the table (a QR code read as "es") don't count
  const junk = (s) => letters(s.t) <= 2 && !/\d/.test(s.t);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const all = segs(lines[i]), head = all.filter((s) => !junk(s));
    if (head.length < 2 || !head.every((s) => startsWithLabel(s.t))) { out.push(all.map((s) => s.t).join(' ')); continue; }
    // a row of headings: the columns start where they start, and the next lines fall into them
    const cols = head.map((s) => ({ x0: s.x0, x1: s.x1, lines: [s.t] }));
    const colOf = (s, h) => {
      let k = 0;
      while (k + 1 < cols.length && s.x0 >= cols[k + 1].x0 - h) k++;
      // a heading well to the right of the last column, read later: a column of its own
      if (k === cols.length - 1 && s.x0 > cols[k].x1 + 2 * h && startsWithLabel(s.t)) { cols.push({ x0: s.x0, x1: s.x1, lines: [] }); k++; }
      cols[k].x1 = Math.max(cols[k].x1, s.x1);
      return k;
    };
    let j = i + 1;
    for (; j < lines.length && j <= i + 12; j++) {
      const ss = segs(lines[j]).filter((s) => !junk(s));
      // a part that runs on into the next column means the table is over
      if (ss.some((s) => { let k = 0; while (k + 1 < cols.length && s.x0 >= cols[k + 1].x0 - lines[j].h) k++; return k + 1 < cols.length && s.x1 > cols[k + 1].x0 + lines[j].h; })) break;
      for (const s of ss) cols[colOf(s, lines[j].h)].lines.push(s.t);
    }
    for (const c of cols) {
      // a heading may run over two lines (\"MÉTHODE DE\" / \"SÉCHAGE\"): capitals and no digit
      let n = 1;
      while (n < c.lines.length && /\p{Lu}/u.test(c.lines[n]) && c.lines[n] === c.lines[n].toUpperCase() && !/\d/.test(c.lines[n]) && n < 3) n++;
      out.push(c.lines.slice(0, n).join(' '), ...c.lines.slice(n));
    }
    i = j - 1;
  }
  return out.join('\n');
}
