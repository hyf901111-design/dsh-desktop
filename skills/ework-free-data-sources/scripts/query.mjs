import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const DIRECTORY = JSON.parse(readFileSync(new URL('../references/sources.json', import.meta.url), 'utf8'));
const UA = 'EWorkOdyssey/1.1 (https://github.com/awake-ai-lab/sherlock-desktop)';
const MAX_BYTES = 3_000_000;
// Some feeds round a small negative change to "-0.00". Normalize only
// signed zero: the tool transport rejects numbers that cannot round-trip
// through JSON. Keep the independently reported, non-zero change intact.
const num = value => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? (Object.is(number, -0) ? 0 : number) : null;
};
const clean = value => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').trim().slice(0, 1200) : '';
// DOI suffixes may contain parentheses. Encode path segments so links survive
// the native table's Markdown syntax without changing the DOI's identity.
const doiLink = value => typeof value === 'string' && value ? `https://doi.org/${value.split('/').map(part => encodeURIComponent(part).replace(/[()]/g, char => `%${char.charCodeAt(0).toString(16)}`)).join('/')}` : null;
export class PublicDataError extends Error {
  constructor(code, message, retryAfterSeconds) { super(message); this.name = 'PublicDataError'; this.code = code; if (retryAfterSeconds) this.retryAfterSeconds = retryAfterSeconds; }
}
const fail = message => { throw new PublicDataError('INVALID_PARAMETERS', message); };
function token(p, name, pattern, fallback) { const v = p[name] ?? fallback; if (typeof v !== 'string' || !pattern.test(v)) fail(`参数 ${name} 无效`); return v; }
function integer(p, name, min, max, fallback) { const v = p[name] ?? fallback; if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) fail(`参数 ${name} 必须为 ${min}–${max} 的整数`); return v; }
function coordinate(p, name, min, max) { const v = p[name]; if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(`参数 ${name} 无效`); return v.toFixed(4); }
function text(p, name, min = 1) { const v = p[name]; if (typeof v !== 'string' || v.trim().length < min || v.length > 200 || /[\x00-\x1f]/.test(v)) fail(`参数 ${name} 需要 ${min}–200 字符`); return v.trim(); }
function url(base, values) { const u = new URL(base); for (const [k, v] of Object.entries(values)) u.searchParams.set(k, String(v)); return u.href; }
function latest(records) { return records.map(r => r.time).filter(Boolean).sort().at(-1) ?? null; }
function csv(body) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '"') { if (quoted && body[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
    else if (c === '\n' && !quoted) { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  const header = rows.shift() ?? []; return rows.filter(r => r.length === header.length).map(r => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}
// The ECB publishes the same daily EUR fixings as a small, all-currency
// document. Parse only its closed Cube grammar. Never expand XML entities.
const ecbHistory = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml';
const validDay = time => /^\d{4}-\d\d-\d\d$/.test(time) && Number.isFinite(Date.parse(time)) &&
  new Date(time).toISOString().slice(0, 10) === time;
function ecbDays(xml, now) {
  const fail = () => { throw Error('invalid ECB reference rates'); };
  const head = xml.indexOf('<Cube>');
  if (head < 0 || head > 2048 || /<!|&/.test(xml) ||
      !xml.slice(0, head).includes('<gesmes:name>European Central Bank</gesmes:name>') ||
      !xml.slice(0, head).includes('http://www.ecb.int/vocabulary/2002-08-01/eurofxref')) fail();
  let i = head + '<Cube>'.length;
  const read = pattern => {
    pattern.lastIndex = i;
    const m = pattern.exec(xml);
    if (m) i = pattern.lastIndex;
    return m;
  };
  const records = [], today = new Date(now).toISOString().slice(0, 10);
  while (!read(/\s*<\/Cube>\s*<\/gesmes:Envelope>\s*$/y)) {
    const time = read(/\s*<Cube\s+time=(["'])(\d{4}-\d\d-\d\d)\1\s*>/y)?.[2];
    if (!time || !validDay(time) || time > today || records.length >= 91 ||
        records.length && time >= records.at(-1).time) fail();
    const rates = {};
    while (!read(/\s*<\/Cube>/y)) {
      const m = read(/\s*<Cube\s+currency=(["'])([A-Z]{3})\1\s+rate=(["'])(\d{1,12}(?:\.\d{1,14})?)\3\s*\/>/y);
      if (!m || m[2] === 'EUR' || Object.hasOwn(rates, m[2]) || !(Number(m[4]) > 0)) fail();
      rates[m[2]] = Number(m[4]);
    }
    if (!Object.keys(rates).length) fail();
    records.push({ time, rates });
  }
  if (!records.length) fail();
  records.reverse();
  return { records, dataTime: records.at(-1).time };
}

function ecbSeries(days, currency, limit) {
  const window = days.records.slice(-limit);
  if (window.length !== limit || window.some(row => !Object.hasOwn(row.rates, currency))) return;
  const records = window.map(({ time, rates }) => ({ time, value: rates[currency], currency, base: 'EUR' }));
  return { ...days, records, units: { value: currency + ' per EUR' } };
}

// Transport measures follow WDI indicator metadata (source 2).
// TEU counts 20-foot equivalents; air freight measures distance × mass.
const WB_UNITS = {
  'SP.POP.65UP.TO.ZS': '% of total population',
  'SP.URB.TOTL.IN.ZS': '% of total population',
  'EG.ELC.RNEW.ZS': '% of total electricity output',
  'NE.CON.PRVT.ZS': '% of GDP',
  'IS.SHP.GOOD.TU': 'TEU',
  'IS.AIR.PSGR': 'passengers',
  'IS.AIR.GOOD.MT.K1': 'million ton-km',
  'IS.RRS.TOTL.KM': 'route-km',
  'SP.DYN.CBRT.IN': 'births per 1,000 people', 'NY.GDP.MKTP.CD': 'current USD', 'NY.GDP.PCAP.CD': 'current USD/person', 'SP.POP.TOTL': 'persons', 'FP.CPI.TOTL.ZG': '% per year', 'NY.GDP.MKTP.KD.ZG': '% per year', 'SL.UEM.TOTL.ZS': '% of labor force' };
const chineseIndex = symbol => /^(?:sh000\d{3}|sz399\d{3})$/.test(symbol);
const quoteUnit = symbol => chineseIndex(symbol) ? 'points' : symbol.startsWith('hk') ? 'HKD' : symbol.startsWith('us') ? 'USD' : 'CNY';
// This CNY/lot tuple is specific to mainland A-share quotes. The feed
// rounds to whole lots. Never infer an exact share count from that value.
function mainlandTrades(symbol, f) {
  if (!/^(?:sh(?:60[0135]|688)|sz(?:00[0-3]|30[01]))\d{3}$/.test(symbol) ||
      symbol.slice(2) !== f[2] || !/^\d{1,15}$/.test(f[6] ?? '') || f[6] !== f[36]) return {};
  const tuple = f[35]?.split('/');
  if (tuple?.length !== 3 || !(num(f[3]) > 0) || num(tuple[0]) !== num(f[3]) || tuple[1] !== f[6] ||
      !/^\d{1,16}(?:\.\d{1,6})?$/.test(tuple[2]) || Number(tuple[2]) > Number.MAX_SAFE_INTEGER ||
      !/^\d{1,12}(?:\.\d+)?$/.test(f[37] ?? '') ||
      Math.abs(Number(f[37]) * 10000 - Number(tuple[2])) > 10000) return {};
  // Keep the original yuan amount. The separate 10k-CNY field only
  // validates the tuple's scale and must never replace its precision.
  return {volumeLots: Number(f[6]), volumeUnit: '手', turnoverCny: Number(tuple[2]), turnoverUnit: '元'};
}
const krakenUsd = Object.freeze({
  XBTUSD: ['XXBTZUSD','BTC'], ETHUSD: ['XETHZUSD','ETH'], SOLUSD: ['SOLUSD','SOL'],
  XRPUSD: ['XXRPZUSD','XRP'], XDGUSD: ['XDGUSD','DOGE'], LTCUSD: ['XLTCZUSD','LTC'],
  ADAUSD: ['ADAUSD','ADA'], DOTUSD: ['DOTUSD','DOT']
});

function krakenQuotes(payload, pairs) {
  if (!Array.isArray(payload?.error) || payload.error.length || !payload.result) throw Error('Kraken ticker response error');
  const records = pairs.map(pair => {
    const [key,asset] = krakenUsd[pair], quote = payload.result[key];
    const price = num(quote?.c?.[0]), openToday = num(quote?.o);
    if (!(price > 0)) throw Error('missing ticker: ' + pair);
    const volume24h = num(quote.v?.[1]), vwap24h = num(quote.p?.[1]), trades24h = num(quote.t?.[1]);
    const turnover24h = volume24h !== null && volume24h >= 0 && vwap24h > 0 ? volume24h*vwap24h : null;
    return {pair, asset, price, openToday, changePercentToday: openToday > 0 ? 100 * (price/openToday - 1) : null,
      volume24h, vwap24h, trades24h, turnover24h, high24h:num(quote.h?.[1]), low24h:num(quote.l?.[1])};
  });
  return {records, units:{price:'USD',openToday:'USD',changePercentToday:'%',high24h:'USD',low24h:'USD',
    vwap24h:'USD',trades24h:'trades',volume24h:'base asset',turnover24h:'USD'},
    dataTime:null, timeMeaning:'未提供逐笔报价时点，receivedAt 仅为获取时间。涨跌幅自 UTC 00:00 起，近24小时成交额按成交量与同窗成交量加权均价估算。'};
}

// The publisher feed mixes future print issues and online-first articles.
// Only show entries that explicitly carry an Available online date. This is
// a closed, read-only RSS projection. Never follow feed links or expand XML.
function scienceOnline(xml,issn,limit,at) {
  const compact=issn.replace('-','');
  const endpoint='https://rss.sciencedirect.com/publication/science/'+compact;
  if (typeof xml!=='string'||/<!DOCTYPE|<!ENTITY/iu.test(xml)||!xml.includes('<atom:link href="'+endpoint+'" rel="self"')||
      !xml.trimEnd().endsWith('</channel></rss>')) throw Error('publisher feed identity');
  const label=s=>clean(s).replace(/&(?:amp|quot|apos|lt|gt|nbsp);/gu,c=>
    ({'&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>','&nbsp;':' '})[c]);
  const journal=label(xml.match(/<channel><title><!\[CDATA\[ScienceDirect Publication: ([^\n]*?)\]\]><\/title>/u)?.[1]);
  const stamp=Date.parse(xml.match(/<lastBuildDate>([^<]+)<\/lastBuildDate>/u)?.[1]);
  if(!journal||!Number.isFinite(stamp)||stamp>at+300000) throw Error('publisher feed date');
  const built=new Date(stamp).toISOString();
  const all=xml.split('<item>').slice(1),seen=new Set(),articles=[];
  if(!all.length||all.length>500)throw Error('unexpected publisher feed size');
  const months='January February March April May June July August September October November December'.split(' ');
  for(const text of all){
    const item=text.split('</item>')[0];
    const description=item.match(/<description><!\[CDATA\[([\s\S]+?)\]\]><\/description>/u)?.[1];
    if(!description)throw Error('invalid article metadata');
    if(!description.startsWith('<p>Publication date: Available online '))continue;
    const found=description.match(/^<p>Publication date: Available online (\d{1,2}) ([A-Za-z]+) (\d{4})<\/p><p><b>Source:<\/b> (.+?)<\/p>/u);
    if(!found||label(found[4]).split(', Volume ')[0]!==journal)throw Error('unknown publication date or journal');
    const time=found[3]+'-'+String(months.indexOf(found[2])+1).padStart(2,'0')+'-'+found[1].padStart(2,'0');
    const title=label(item.match(/<title><!\[CDATA\[([\s\S]+?)\]\]><\/title>/u)?.[1]);
    const pii=item.match(/<link>https:\/\/www\.sciencedirect\.com\/science\/article\/pii\/(S[A-Z0-9]{16})(?:\?dgcid=rss_sd_all)?<\/link>/u)?.[1];
    if(!pii?.startsWith('S'+compact)||seen.has(pii)||!title||!item.includes('>https://www.sciencedirect.com/science/article/pii/'+pii+'</guid>')||
        new Date(time).toISOString().slice(0,10)!==time||time>built.slice(0,10))throw Error('invalid article identity');
    seen.add(pii);
    const byline=description.match(/<p>Author\(s\): (.*?)<\/p>/u)?.[1];
    const authors=byline?byline.split(', ').map(label).filter(Boolean):[];
    if(authors.join('、').length>1900)throw Error('byline too long');
    articles.push({title,pii,issn,time,journal,authors,authorCount:authors.length,
      url:'https://www.sciencedirect.com/science/article/pii/'+pii});
  }
  articles.sort((a,b)=>b.time.localeCompare(a.time));
  return {records:articles.slice(0,limit),units:{},dataTime:built,
    timeMeaning:'dataTime 为出版方订阅源的生成时间。文章日期只取 Available online，按日显示，卷期月份不参与。',
    coverage:{issn,journal,limit,feedSize:all.length,total:articles.length,order:'available-online-desc'}};
}

// A calendar month is a small, complete Treasury Atom feed. Read actual
// publication dates (including weekends/holidays at month boundaries).
const treasuryBase = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml';
const curveFields = ['1MONTH','1_5MONTH','2MONTH','3MONTH','4MONTH','6MONTH','1YEAR','2YEAR','3YEAR','5YEAR','7YEAR','10YEAR','20YEAR','30YEAR'];
const treasuryUrl = month => treasuryBase + '?data=daily_treasury_yield_curve&field_tdr_date_value_month=' + month;
const treasuryMonth = at => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit'}).format(at).replace('-','');
function parYields(xml, month, at) {
  const invalid = () => { throw Error('treasury feed'); };
  const feed = treasuryBase + '-item?data=daily_treasury_yield_curve';
  if (typeof xml!=='string' || /<!|rel="next"/iu.test(xml) || !xml.trimEnd().endsWith('</feed>') ||
      !xml.includes('<feed xml:base="'+treasuryBase+'"') || !xml.includes('<title type="text">DailyTreasuryYieldCurveRateData</title>') ||
      !xml.includes('<id>'+feed+'</id>')) invalid();
  const seen = new Set(), parts = xml.split('<entry>').slice(1);
  if (parts.length>31 || parts.length!==(xml.match(/<entry\b/gu)??[]).length) invalid();
  const records=parts.map(part=>{
    const fields = part.match(/<m:properties>([\s\S]*?)<\/m:properties>/u)?.[1];
    const id = fields?.match(/<d:Id m:type="Edm.Int32">(\d+)<\/d:Id>/u)?.[1];
    const time = fields?.match(/<d:NEW_DATE m:type="Edm.DateTime">(\d{4}-\d{2}-\d{2})T00:00:00<\/d:NEW_DATE>/u)?.[1];
    if (!fields || !id || !part.includes('<id>'+feed+'&amp;id='+id+'</id>') ||
        !time || time.slice(0,7).replace('-','')!==month || seen.has(time) || Date.parse(time)>at ||
        new Date(time).toISOString().slice(0,10)!==time || !part.includes('</entry>')) invalid();
    seen.add(time);
    const yields={};
    for(const [,key,value] of fields.matchAll(/<d:BC_([\d_]+(?:MONTH|YEAR)) m:type="Edm.Double">(-?\d{1,2}(?:\.\d{1,2})?)<\/d:BC_\1>/gu)){
      if (!curveFields.includes(key) || Object.hasOwn(yields,key)) invalid();
      yields[key]=Number(value)||0;
    }
    // BC_30YEARDISPLAY repeats 30 years. Never invent missing rates or
    // silently discard a new maturity when Treasury changes the series.
    const tags=[...fields.matchAll(/<d:BC_([A-Z\d_]+)\b/gu)].map(m=>m[1]).filter(k=>k!=='30YEARDISPLAY');
    if (tags.length!==curveFields.length || Object.keys(yields).length!==tags.length) invalid();
    return {time,yields};
  }).sort((a,b)=>a.time.localeCompare(b.time));
  return {records:records.slice(-2),dataTime:records.at(-1)?.time??null,units:{yields:'%'},
    timeMeaning:'美国财政部名义国债平价收益率曲线，日期为 NEW_DATE，只取已公布的日期。'};
}

// GitHub's /latest can be a rolling nightly or an asset collection even
// if prerelease=false. Only promise a result within this bounded page.
const releasePage = repo => 'https://api.github.com/repos/'+repo+'/releases?per_page=5';
function publishedVersion(items, repo, at) {
  if (!Array.isArray(items) || items.length>5) throw Error('release page');
  const candidates=[];
  const seen=new Set();
  for(const row of items){
    const {id,tag_name:version,html_url:url,published_at:time,draft,prerelease}=row;
    if (!Number.isSafeInteger(id) || id<1 || seen.has(id) || typeof row.url!=='string' ||
        row.url.toLowerCase()!=='https://api.github.com/repos/'+repo.toLowerCase()+'/releases/'+id ||
        typeof prerelease!=='boolean'||typeof draft!=='boolean') throw Error('release identity');
    seen.add(id);
    if (draft || prerelease || typeof version!=='string' || !/^v?\d{1,8}\.\d{1,8}(?:\.\d{1,8}){1,2}$/iu.test(version) ||
        /nightly|preview|snapshot|canary|unstable|alpha|beta|\brc\d*\b|预览|测试版|候选版/iu.test(row.name??'')) continue;
    const name=row.url.slice('https://api.github.com/repos/'.length,-('/releases/'+id).length);
    if (url!=='https://github.com/'+name+'/releases/tag/'+version ||
        typeof time!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/u.test(time) ||
        new Date(time).toISOString()!==time.slice(0,-1)+'.000Z' || Date.parse(time)>at) throw Error('release date or tag');
    candidates.push({name,version,releaseId:id,time,url});
  }
  candidates.sort((a,b)=>b.time.localeCompare(a.time));
  if (!candidates.length || candidates[0].time===candidates[1]?.time) throw Error('no unique versioned release');
  return {records:candidates.slice(0,1),units:{},dataTime:candidates[0].time,
    coverage:{inspected:items.length,limit:5,criteria:'versioned-release'},
    timeMeaning:'核对接口返回的前 5 条 Release，排除草稿、预发布和无数字版本号的滚动标签。时间取 published_at（UTC）。'};
}

export function catalog(category) {
  if (category !== undefined && (typeof category !== 'string' || category.length > 40)) fail('类别无效');
  return structuredClone({ ...DIRECTORY, sources: DIRECTORY.sources.filter(s => !category || s.category === category || s.categories?.includes(category)) });
}
export function prepareRequest(sourceId, p = {}, at = Date.now()) {
  const source = DIRECTORY.sources.find(s => s.id === sourceId);
  if (!source) throw new PublicDataError('UNKNOWN_SOURCE', '来源不在内置目录中，请先查询 catalog');
  if (!source.queryable || !source.defaultEligible) throw new PublicDataError('SOURCE_REQUIRES_SETUP', `该来源需要先核对接入条件：${source.limitations}`);
  if (!p || typeof p !== 'object' || Array.isArray(p) || Object.keys(p).some(k => !Object.hasOwn(source.parameters, k))) fail('存在不支持的参数；禁止传入任意URL、密钥或请求头');
  let endpoint, normalize, headers = { 'user-agent': UA, accept: 'application/json' };
  const limit = Object.hasOwn(source.parameters, 'limit') ? integer(p, 'limit', 1, 100, sourceId === 'coinbase-candles' ? 30 : sourceId === 'met-weather' ? 24 : 20) : 100;
  if (sourceId === 'world-bank') {
    const country = token(p, 'country', /^[A-Z]{3}(?:;[A-Z]{3}){0,11}$/), indicator = token(p, 'indicator', /^[A-Z0-9.]{3,60}$/);
    const countries = country.split(';');
    if (countries.includes('ALL') || new Set(countries).size !== countries.length) fail('country 请填不重复的三字国家代码，多国用英文分号分隔');
    const year = new Date().getUTCFullYear(), start = integer(p, 'start', 1900, year, year - 6), end = integer(p, 'end', start, year, year);
    if (end - start > 30) fail('最多查询30年的指标');
    if (countries.length * (end - start + 1) > 100) fail('国家数与年度数的乘积不能超过100，请分批查询，避免遗漏下一页');
    // The known indicator units come from the World Development Indicators
    // collection. Other World Bank databases are still available by ID.
    endpoint = url(`https://api.worldbank.org/v2/country/${country}/indicator/${indicator}`, { format: 'json', date: `${start}:${end}`, per_page: 100, ...(Object.hasOwn(WB_UNITS, indicator) ? { source: 2 } : {}) });
    normalize = data => {
      if (!Array.isArray(data?.[1]) || Number(data[0]?.pages) > 1) throw Error('invalid indicators');
      const seen = new Set(), missing = new Set(), regions = {};
      for (const code of countries) for (let y = start; y <= end; y++) missing.add(code + ':' + y);
      const records = data[1].map(r => {
        const code = r.countryiso3code ?? (countries.length === 1 ? country : undefined);
        const key = code + ':' + r.date;
        if (!missing.has(key) || seen.has(key) || r.indicator?.id !== undefined && r.indicator.id !== indicator ||
            countries.length > 1 && !r.indicator?.id) throw Error('unexpected country, indicator or year');
        seen.add(key);
        if (/^[A-Z]{2}$/.test(r.country?.id)) {
          if (regions[code] && regions[code] !== r.country.id) throw Error('inconsistent country');
          regions[code] = r.country.id;
        }
        const value = num(r.value);
        if (value !== null) missing.delete(key);
        return { country: r.country?.value, countryCode: code, indicator: r.indicator?.value, indicatorCode: r.indicator?.id, time: String(r.date), value };
      }).sort((a, b) => a.time.localeCompare(b.time) || countries.indexOf(a.countryCode) - countries.indexOf(b.countryCode));
      return { records, units: { value: WB_UNITS[indicator] ?? '来源未提供单位，先核对指标元数据' },
        dataTime: latest(records.filter(r => r.value !== null)), releasedAt: data[0]?.lastupdated ?? null,
        coverage: { countries, start, end, missing: [...missing], regions } };
    };
  } else if (sourceId === 'ecb-fx') {
    const currency = token(p, 'currency', /^[A-Z]{3}$/); if (currency === 'EUR') fail('基准已是EUR，请选择报价货币');
    endpoint = url(`https://data-api.ecb.europa.eu/service/data/EXR/D.${currency}.EUR.SP00.A`, { format: 'csvdata', lastNObservations: limit }); headers.accept = 'text/csv';
    normalize = body => {
      const records = csv(body).map(r => ({ time: r.TIME_PERIOD, value: num(r.OBS_VALUE), currency: r.CURRENCY,
        base: r.CURRENCY_DENOM, status: r.OBS_STATUS })).sort((a, b) => a.time.localeCompare(b.time));
      if (!records.length || records.length > limit || records.some((r, i) => !validDay(r.time) ||
          r.currency !== currency || r.base !== 'EUR' || i && records[i-1].time === r.time ||
          r.value !== null && r.value <= 0)) throw Error('invalid exchange rates');
      return { records, units: { value: currency + ' per EUR' }, dataTime: latest(records.filter(r => r.value !== null)) };
    };
  } else if (sourceId === 'kraken-ticker' && Object.hasOwn(p,'pairs')) {
    const {pairs} = p;
    if (Object.hasOwn(p,'pair') || !Array.isArray(pairs) || pairs.length < 2 || pairs.length > 8 ||
        pairs.some(pair => typeof pair !== 'string' || !Object.hasOwn(krakenUsd,pair)) ||
        new Set(pairs).size !== pairs.length) fail('请提供 2–8 个互不重复的受支持美元现货交易对。');
    const selected = [...pairs];
    endpoint = url('https://api.kraken.com/0/public/Ticker', {pair:selected.join(',')});
    normalize = payload => krakenQuotes(payload,selected);
  } else if (sourceId.startsWith('kraken-')) {
    const pair = token(p, 'pair', /^[A-Z0-9]{5,14}$/), candle = sourceId === 'kraken-candles';
    const interval = candle ? integer(p, 'interval', 1, 21600, 1440) : null;
    if (candle && ![1,5,15,30,60,240,1440,10080,21600].includes(interval)) fail('不支持的K线粒度');
    endpoint = url(`https://api.kraken.com/0/public/${candle ? 'OHLC' : 'Ticker'}`, { pair, ...(candle ? { interval } : {}) });
    normalize = d => {
      if (d.error?.length || !d.result) throw Error('kraken failed');
      const key = Object.keys(d.result).find(k => k !== 'last'), values = d.result[key]; if (!values) throw Error('no pair');
      const price = num(values.c?.[0]), openToday = num(values.o);
      // Kraken's opening price is midnight UTC, not a rolling 24-hour price.
      // Keep the raw calculation and an explicit display fallback together so
      // a missing opening price never turns into a fabricated zero change.
      const changePercentToday = price !== null && openToday !== null && openToday > 0 ? (price - openToday) / openToday * 100 : null;
      const changeTodayDetail = changePercentToday !== null && Number.isFinite(changePercentToday)
        ? `日内涨跌幅 ${changePercentToday.toFixed(2)}%（UTC 00:00 起）` : '日内涨跌幅：来源未提供有效UTC开盘价';
      const records = candle ? values.slice(-limit).map(r => ({ time: new Date(r[0] * 1000).toISOString(), open: num(r[1]), high: num(r[2]), low: num(r[3]), close: num(r[4]), volume: num(r[6]), trades: num(r[7]), pair: key })) : [{ pair: key, price, bid: num(values.b?.[0]), ask: num(values.a?.[0]), volume24h: num(values.v?.[1]), high24h: num(values.h?.[1]), low24h: num(values.l?.[1]), openToday, changePercentToday: Number.isFinite(changePercentToday) ? changePercentToday : null, changeTodayDetail, time: null }];
      if (!records.length || (candle ? records.some(r => r.close === null) : records[0].price === null)) throw Error('no valid price');
      // Verified AssetPairs identities, not a suffix guess. Unknown pairs keep
      // their native identity with missing units; no prose is used as a currency.
      const identities = {
        ...Object.fromEntries(Object.entries(krakenUsd).map(([pair,[id,base]]) => [pair,[id,base,'USD']])),
        XBTEUR:['XXBTZEUR','BTC','EUR'], ETHEUR:['XETHZEUR','ETH','EUR'],
        XBTUSDT:['XBTUSDT','BTC','USDT'], ETHUSDT:['ETHUSDT','ETH','USDT'],
        DOGEUSD:['XDGUSD','DOGE','USD']
      };
      const identity = identities[pair] ?? Object.values(identities).find(value=>value[0]===pair);
      if(identity && key!==identity[0] && key!==pair) throw Error('unexpected Kraken pair');
      const [,baseUnit,quoteUnit] = identity ?? [];
      return { records, units: { price: quoteUnit, open: quoteUnit, high: quoteUnit, low: quoteUnit, close: quoteUnit, volume: baseUnit, volume24h: baseUnit, ...(!candle ? { openToday: quoteUnit, changePercentToday: '%' } : {}) }, dataTime: candle ? latest(records) : null, ...(candle ? { granularitySeconds: interval * 60, note: '最后一根可能尚未收盘' } : { timeMeaning: '报价时点未提供；receivedAt仅为获取时间；openToday为UTC 00:00开盘价，changePercentToday=(price-openToday)/openToday×100，不是滚动24h涨跌幅' }) };
    };
  } else if (sourceId.startsWith('coinbase-')) {
    const product = token(p, 'product', /^[A-Z0-9]{2,12}-[A-Z0-9]{2,12}$/), [base, quote] = product.split('-');
    const candle = sourceId === 'coinbase-candles';
    const granularity = candle ? integer(p, 'granularity', 60, 86400, 86400) : null;
    if (candle && ![60, 300, 900, 3600, 21600, 86400].includes(granularity)) fail('不支持的K线粒度');
    endpoint = url(`https://api.exchange.coinbase.com/products/${product}/${candle ? 'candles' : 'ticker'}`, candle ? { granularity } : {});
    normalize = data => {
      const records = candle ? data.filter(r => Array.isArray(r) && r.length >= 6).sort((a, b) => a[0] - b[0]).slice(-limit).map(r => ({ time: new Date(r[0] * 1000).toISOString(), low: num(r[1]), high: num(r[2]), open: num(r[3]), close: num(r[4]), volume: num(r[5]), product })) : [{ product, price: num(data.price), bid: num(data.bid), ask: num(data.ask), volume: num(data.volume), time: data.time ?? null }];
      if (!records.length || (candle ? records.some(r => r.close === null) : records[0].price === null)) throw Error('no price');
      return { records, units: { price: quote, open: quote, high: quote, low: quote, close: quote, volume: base }, dataTime: latest(records), ...(candle ? { granularitySeconds: granularity, note: '最后一根可能尚未收盘；源可能省略无成交区间' } : {}) };
    };
  } else if (sourceId === 'met-weather') {
    endpoint = url('https://api.met.no/weatherapi/locationforecast/2.0/compact', { lat: coordinate(p, 'lat', -90, 90), lon: coordinate(p, 'lon', -180, 180) });
    normalize = (data, receivedMs = Date.now()) => {
      const { timeseries, meta } = data.properties;
      // This amount applies to [time, time + 1h). Never divide a six-hour
      // total or infer zero from the condition icon or a missing period.
      const records = timeseries.filter(r => Date.parse(r.time) >= receivedMs).slice(0, limit).map(r => ({
        time: r.time, ...r.data.instant.details,
        condition: r.data.next_1_hours?.summary?.symbol_code ?? null,
        precipitation_1h: r.data.next_1_hours?.details?.precipitation_amount ?? null
      }));
      return {
        records, units: { ...meta.units, precipitation_1h: meta.units.precipitation_amount }, dataTime: meta.updated_at,
        timeMeaning: 'dataTime 为发布时间，time 为预报有效时刻。仅保留获取时点以后的实际预报时刻，间隔以来源为准。precipitation_1h 是从该时刻起下一小时预报降水量，缺测不作零。'
      };
    };
  } else if (sourceId === 'usgs-earthquakes') {
    const magnitude = p.minMagnitude ?? 2.5; if (typeof magnitude !== 'number' || !Number.isFinite(magnitude) || magnitude < -2 || magnitude > 10) fail('minMagnitude无效');
    const days = integer(p, 'days', 1, 7, 1);
    const end = new Date(), start = new Date(end.getTime() - days * 86400000);
    endpoint = url('https://earthquake.usgs.gov/fdsnws/event/1/query', { format: 'geojson', starttime: start.toISOString(), endtime: end.toISOString(), minmagnitude: magnitude, limit, orderby: 'time' });
    normalize = data => { const records = data.features.map(f => ({ id: f.id, time: new Date(f.properties.time).toISOString(), magnitude: num(f.properties.mag), place: clean(f.properties.place), longitude: num(f.geometry?.coordinates?.[0]), latitude: num(f.geometry?.coordinates?.[1]), depth: num(f.geometry?.coordinates?.[2]), url: f.properties.url })); return { records, units: { magnitude: '源震级类型见USGS事件', depth: 'km', latitude: 'degree', longitude: 'degree' }, dataTime: latest(records), coverage: { start: start.toISOString(), end: end.toISOString() } }; };
  } else if (sourceId === 'sciencedirect-online') {
    const issn=token(p,'issn',/^\d{4}-\d{3}[\dX]$/);
    const compact=issn.replace('-','');
    if (limit>40 || compact==='00000000' ||
        [...compact].reduce((sum,c,i)=>sum+(c==='X'?10:Number(c))*(8-i),0)%11!==0)
      fail('请核对期刊 ISSN 校验位，条数限 1–40。');
    endpoint='https://rss.sciencedirect.com/publication/science/'+compact;
    headers.accept='application/rss+xml';
    normalize=(xml,at=Date.now())=>scienceOnline(xml,issn,limit,at);
  } else if (sourceId === 'crossref') {
    // Topical queries use Crossref's relevance ranking. Sorting these by
    // publication time alone loses topic precision. Only a journal identity
    // enables the latest/closed-year path. Recompute today's cutoff on replay.
    const journal = Object.hasOwn(p, 'issn');
    if ((journal && Object.hasOwn(p,'query')) || (!journal && Object.hasOwn(p,'year')))
      fail('请选择主题相关度检索，或只用 ISSN 跟踪指定期刊。固定出版年仅适用于期刊。');
    const online = p.dateField === 'online';
    if (Object.hasOwn(p,'dateField') && (!journal || !online || Object.hasOwn(p,'year')))
      fail('dateField 只支持 online，请指定 ISSN 并省略固定出版年。');
    const publication = online ? 'published-online' : 'published';
    const selection = 'DOI,title,author,'+publication+',publisher,URL,type';
    let issue;
    if (journal) {
      const issn = token(p,'issn',/^\d{4}-\d{3}[\dX]$/);
      const year = Object.hasOwn(p, 'year') ? integer(p, 'year', 1600, new Date().getUTCFullYear()-1) : undefined;
      const through = year ? year+'-12-31' : new Date().toISOString().slice(0,10);
      const filter = ['type:journal-article','issn:'+issn,...(year?['from-pub-date:'+year+'-01-01']:[]),(online?'until-online-pub-date:':'until-pub-date:')+through];
      endpoint = url('https://api.crossref.org/works', {filter:filter.join(','),sort:publication,order:'desc',
        rows:limit,select:selection+',container-title,ISSN'});
      issue = {issn,through,limit,...(online?{dateField:'online'}:{}),...(year?{year}:{})};
    } else endpoint = url('https://api.crossref.org/works', {query:text(p,'query'),rows:limit,select:selection});
    normalize = data => {
      // Crossref XML metadata can still contain one level of character
      // entities in the JSON API. Decode only text after stripping markup.
      const entity={amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>'};
      const label=value=>clean(value).replace(/&(amp|quot|apos|nbsp|lt|gt);/g,(_,key)=>entity[key]);
      const records = data.message.items.map(r=>{
        const parts=r[publication]?.['date-parts']?.[0];
        const time=parts?.map((v,i)=>String(v).padStart(i?2:4,'0')).join('-')??null;
        const authors=(r.author??[]).map(a=>label(a.name||[a.given,a.family].filter(Boolean).join(' '))).filter(Boolean);
        const item={doi:r.DOI,title:label(r.title?.[0]),authors:authors.slice(0,20),publisher:label(r.publisher),
          url:doiLink(r.DOI),type:r.type,time};
        if(!issue)return item;
        if(!r.ISSN?.includes(issue.issn)||item.type!=='journal-article'||!item.doi||!time||
            !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/u.test(time)||time>issue.through||
            issue.year&&time.slice(0,4)!==String(issue.year))throw Error('journal scope mismatch');
        // A journal byline is read in source order. Fit as many complete
        // names as the report summary can hold, including room for the
        // DOI and a disclosure when an unusually long roster is clipped.
        let room=2000-String(item.doi).length-44;
        const byline=[];
        for (const author of authors) {
          room-=author.length+1;
          if (room<0) break;
          byline.push(author);
        }
        return {...item,authors:byline,journal:label(r['container-title']?.[0]),issn:issue.issn,authorCount:authors.length};
      });
      const count=data.message['total-results'];
      if(issue&&(records.length>limit||!Number.isInteger(count)||count<records.length||new Set(records.map(r=>r.doi.toLowerCase())).size!==records.length))
        throw Error('invalid journal response');
      return {records,units:{},dataTime:null,
        timeMeaning:online?'records.time 仅取 Crossref 的 published-online 字段。未登记上线日期的文章不会出现在结果中。':'records.time为来源出版日期，可能只到年/月；无统一数据时点',
        ...(issue?{coverage:{...issue,total:count,order:publication+'-desc'}}:{})};
    };
  } else if (sourceId === 'treasury-curve') {
    const month=treasuryMonth(at);
    headers.accept='application/atom+xml, application/xml';
    endpoint=treasuryUrl(month);
    normalize=(xml,received=Date.now())=>parYields(xml,month,received);
  } else if (sourceId === 'github-releases') {
    const repo=token(p,'repo',/^[A-Za-z0-9_.-]{1,80}\/[A-Za-z0-9_.-]{1,100}$/u);
    if (repo.split('/').some(part => part === '.' || part === '..')) fail('仓库名无效');
    headers.accept='application/vnd.github+json';
    endpoint=releasePage(repo);
    normalize=(items,received=Date.now())=>publishedVersion(items,repo,received);
  } else if (sourceId === 'github-repo') {
    const repo = token(p, 'repo', /^[A-Za-z0-9_.-]{1,80}\/[A-Za-z0-9_.-]{1,100}$/);
    if (repo.split('/').some(part => part === '.' || part === '..')) fail('仓库名无效');
    endpoint = `https://api.github.com/repos/${repo}`;
    normalize = d => { if (typeof d.full_name !== 'string') throw Error('invalid repository'); return ({ records: [{ name: d.full_name, description: clean(d.description), stars: num(d.stargazers_count), forks: num(d.forks_count), openIssues: num(d.open_issues_count), language: d.language, url: d.html_url, time: d.updated_at, pushedAt: d.pushed_at, license: d.license?.spdx_id ?? null }], units: { stars: 'stars', forks: 'forks', openIssues: 'issues (包含PR)' }, dataTime: d.updated_at ?? null, timeMeaning: '仓库更新时间，不是计数的实测时间；计数为本次快照' }); };
  } else if (sourceId === 'npm-downloads') {
    const name = token(p, 'package', /^(?:@[a-z0-9_.-]{1,100}\/)?[a-z0-9_.-]{1,100}$/);
    if (name.replace(/^@/u,'').split('/').some(s=>s==='.'||s==='..')) fail('npm 包名无效');
    const period = token(p, 'period', /^last-(?:day|week|month)$/, 'last-week');
    const days = Object.hasOwn(p,'dailyDays') ? integer(p,'dailyDays',7,30) : undefined;
    if (days && period !== 'last-month') fail('逐日统计使用 last-month，按 dailyDays 取最近 7 至 30 个已公布日期。');
    endpoint = `https://api.npmjs.org/downloads/${days ? 'range' : 'point'}/${period}/${encodeURIComponent(name)}`;
    if (days) normalize = (d,received=Date.now()) => {
      // Check the full response before trimming. A gap or absent count is
      // unknown, never a zero that can contribute to a sum or a share.
      const start=Date.parse(d.start);
      if (d.package!==name || !Array.isArray(d.downloads) || d.downloads.length!==30 ||
          !Number.isFinite(start) || d.start!==d.downloads[0]?.day || d.end!==d.downloads.at(-1)?.day ||
          d.end>new Date(received).toISOString().slice(0,10)) throw Error('unexpected npm window');
      const records=d.downloads.map(({day,downloads},i)=>{
        if (day!==new Date(start+i*86400000).toISOString().slice(0,10) ||
            !Number.isSafeInteger(downloads) || downloads<0) throw Error('missing npm day');
        return {package:name,day,downloads};
      }).slice(-days);
      return {records,units:{downloads:'download requests'},dataTime:d.end,timeMeaning:'UTC 统计日，取最近 '+days+' 个已公布日期，含首尾日'};
    };
    else normalize = d => { if (num(d.downloads) === null) throw Error('missing downloads'); return { records: [{ package: d.package, downloads: num(d.downloads), start: d.start, end: d.end }], units: { downloads: 'download requests' }, dataTime: d.end }; };
  } else if (sourceId === 'gdelt-news') {
    endpoint = url('https://api.gdeltproject.org/api/v2/doc/doc', { query: text(p, 'query', 2), mode: 'artlist', format: 'json', maxrecords: limit, timespan: '1day', sort: 'datedesc' });
    normalize = d => { if (!Array.isArray(d.articles)) throw Error('invalid news'); return ({ records: d.articles.map(a => ({ title: clean(a.title), url: a.url, firstSeenAt: a.seendate, domain: a.domain, language: a.language, country: a.sourcecountry })), units: {}, dataTime: null, timeMeaning: 'firstSeenAt为GDELT索引首次发现时间，不是原文发布时间' }); };
  } else if (sourceId === 'tencent-quotes') {
    const symbols = p.symbols; if (!Array.isArray(symbols) || !symbols.length || symbols.length > 12 || symbols.some(s => typeof s !== 'string' || !/^(?:sh\d{6}|sz\d{6}|hk\d{5}|us[A-Z][A-Z0-9.]{0,9})$/.test(s))) fail('symbols必须为1–12个合规交易代码');
    endpoint = url('https://qt.gtimg.cn/', { q: symbols.join(',') }); headers.referer = 'https://gu.qq.com/';
    normalize = body => {
      const records = [...body.matchAll(/v_([A-Za-z0-9.]+)="([^"\r\n]*)"/g)].map(m => { const f = m[2].split('~'); const t = f[30]; return { symbol: m[1], name: clean(f[1]), code: f[2], price: num(f[3]), previousClose: num(f[4]), open: num(f[5]), change: num(f[31]), changePercent: num(f[32]), ...mainlandTrades(m[1], f), high: num(f[33]), low: num(f[34]), time: /^\d{14}$/.test(t ?? '') ? `${t.slice(0,4)}-${t.slice(4,6)}-${t.slice(6,8)} ${t.slice(8,10)}:${t.slice(10,12)}:${t.slice(12,14)}` : null, timezone: m[1].startsWith('us') ? '来源未确认时区' : 'Asia/Shanghai', priceUnit: quoteUnit(m[1]), currency: chineseIndex(m[1]) ? null : quoteUnit(m[1]) }; }).filter(r => symbols.includes(r.symbol) && r.price !== null && r.price > 0);
      if (!records.length) throw Error('no valid quotes'); return { records, units: { price: '各记录priceUnit；指数为points，证券为报价币种', changePercent: '%', ...(records.some(r => r.volumeLots !== undefined) ? {volumeLots:'手，仅沪深 A 股报价，来源按整手取整',turnoverCny:'元，仅沪深 A 股报价，原报成交额'} : {}) }, dataTime: latest(records), missingSymbols: symbols.filter(s => !records.some(r => r.symbol === s)), timeMeaning: '各证券最后报价时间；不把获取时间当交易时间，不同市场不能共用时区' };
    };
  } else if (sourceId === 'sina-index-months') {
    const symbol = token(p,'symbol',/^(?:sh000(?:001|010|016|300|688|698|852|905)|sz399(?:001|006|330|673))$/);
    const nowYear = new Date(at).getUTCFullYear();
    const year = integer(p,'monthlyYear',nowYear-3,nowYear-1);
    // A rolling feed, so keep a margin before the previous December.
    // Never take a partial current month as an historical close.
    const days = [0,600,840,1023][nowYear-year];
    endpoint = url('https://quotes.sina.cn/cn/api/jsonp_v2.php/var%20_=/CN_MarketDataService.getKLineData',
      {symbol,scale:'240',ma:'no',datalen:days});
    normalize = content => {
      // Accept just this callback's JSON array. No evaluation or script loading.
      const body = /^(?:\/\*[^*]{0,256}\*\/\s*)?var\s+_=\((\[[\s\S]*\])\);?$/u.exec(content.trim());
      const rows = JSON.parse(body?.[1] ?? '');
      if(!Array.isArray(rows)||rows.length>days||rows.some((r,i)=>typeof r?.day!=='string'||!validDay(r.day)||
          i&&r.day<=rows[i-1].day))throw Error('invalid index calendar');
      const records=[];
      for(let i=0;i<=12;i++){
        const month=i?year+'-'+String(i).padStart(2,'0'):(year-1)+'-12';
        const list=rows.filter(r=>r.day.startsWith(month+'-'));
        const last=list.at(-1);
        if(list.length<10||+list[0].day.slice(-2)>14||+last.day.slice(-2)<20||
           list.some(r=>!['number','string'].includes(typeof r.close)||!(num(r.close)>0))||
           !rows.some(r=>r.day>last.day)&&last.day!==year+'-12-31')throw Error('incomplete index calendar');
        records.push({symbol,time:last.day,close:num(last.close)});
      }
      return {records,units:{close:'points'},dataTime:latest(records),granularity:'month',adjustment:'不复权',
        timeMeaning:'按新浪财经指数日线汇总，每月最后一条交易日的收盘点位，含上年 12 月基准。'};
    };
  } else if (sourceId === 'tencent-history' && Object.hasOwn(p,'monthlyYear')) {
    const symbol = token(p,'symbol',/^(?:sh000\d{3}|sz399\d{3})$/);
    const year = integer(p,'monthlyYear',1991,new Date().getUTCFullYear()-1);
    if (Object.hasOwn(p,'limit')) fail('完整年度月线不能再截取行数');
    endpoint = url('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get',
      {param:symbol+',month,'+(year-1)+'-12-01,'+year+'-12-31,24,'});
    headers.referer = 'https://gu.qq.com/';
    normalize = d => {
      const bars = d?.data?.[symbol]?.month;
      if (d?.code!==0 || !Array.isArray(bars) || bars.length!==13) throw Error('incomplete monthly bars');
      const records = bars.map((r,i) => {
        const month = i ? year+'-'+String(i).padStart(2,'0') : (year-1)+'-12';
        if (!Array.isArray(r) || typeof r[0]!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(r[0]) ||
            r[0].slice(0,7)!==month || new Date(r[0]).toISOString().slice(0,10)!==r[0] ||
            !['string','number'].includes(typeof r[2]) || !(num(r[2])>0)) throw Error('invalid monthly close');
        return {time:r[0],close:num(r[2]),symbol};
      });
      return {records,units:{close:'points'},dataTime:latest(records),granularity:'month',adjustment:'不复权'};
    };
  } else if (sourceId === 'tencent-history') {
    const symbol = token(p, 'symbol', /^(?:sh\d{6}|sz\d{6}|hk\d{5})$/); endpoint = url('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get', { param: `${symbol},day,,,${limit},` }); headers.referer = 'https://gu.qq.com/';
    normalize = d => { const bars = d.data?.[symbol]?.day; if (!Array.isArray(bars) || !bars.length) throw Error('missing candles'); const records = bars.slice(-limit).map(r => ({ time: r[0], open: num(r[1]), close: num(r[2]), high: num(r[3]), low: num(r[4]), volume: num(r[5]), symbol })); return { records, units: { price: quoteUnit(symbol), volume: '来源原始单位，未核实' }, dataTime: latest(records), adjustment: '不复权' }; };
  } else if (sourceId === 'sina-news') {
    endpoint = url('https://feed.mix.sina.com.cn/api/roll/get', { pageid: 384, lid: 2519, num: Math.min(limit, 50), page: 1 }); headers.referer = 'https://finance.sina.com.cn/';
    normalize = d => ({ records: d.result.data.slice(0, limit).map(r => ({ title: clean(r.title), url: r.url, publisher: clean(r.media_name), time: /^\d{10}$/.test(String(r.ctime)) ? new Date(Number(r.ctime) * 1000).toISOString() : null })), units: {}, dataTime: latest(d.result.data.map(r => ({ time: /^\d{10}$/.test(String(r.ctime)) ? new Date(Number(r.ctime) * 1000).toISOString() : null }))) });
  } else if (sourceId === 'eastmoney-news') {
    const query = text(p, 'query');
    headers.accept = '*/*'; // The fixed public endpoint returns JSONP, not JSON.
    endpoint = url('https://search-api-web.eastmoney.com/search/jsonp', { cb: 'ework', param: JSON.stringify({ uid: '', keyword: query, type: ['cmsArticle'], client: 'web', clientType: 'web', clientVersion: 'curr', param: { cmsArticle: { searchScope: 'default', sort: 'latest', pageIndex: 1, pageSize: limit, preTag: '', postTag: '' } } }) });
    normalize = body => {
      const match = typeof body === 'string' && body.trim().match(/^ework\(([\s\S]*)\);?$/), data = JSON.parse(match?.[1] ?? '');
      if (data.code !== 0 || !Array.isArray(data.result?.cmsArticle)) throw Error('invalid news search');
      const records = data.result.cmsArticle.flatMap(row => {
        const title = clean(row.title), stamp = typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row.date) ? row.date.replace(' ', 'T') + '+08:00' : null;
        let link; try { const address = new URL(row.url); if (address.protocol === 'https:' && !address.username && !address.password) link = address.href; } catch {}
        link ??= /^\d{14,24}$/.test(String(row.code)) ? 'https://finance.eastmoney.com/a/' + row.code + '.html' : undefined;
        return title && stamp && Number.isFinite(Date.parse(stamp)) && link ? [{ title, url: link, publisher: clean(row.mediaName), time: stamp, summary: clean(row.content) }] : [];
      }).sort((a, b) => b.time.localeCompare(a.time)).slice(0, limit);
      return { records, units: {}, dataTime: latest(records), coverage: { query, scope: 'keyword-search-first-page', returned: records.length }, timeMeaning: 'time为搜索结果提供的报道时间；summary是匹配片段，未读原文不能扩写全文事实。搜索匹配仍须按本卡主题逐条核对；仅首页，不代表区间全部报道。' };
    };
  } else if (sourceId === 'eastmoney-announcements') {
    // A separate, bounded query per issuer avoids a combined first page being
    // dominated by one company and silently omitting the other requested ones.
    const symbol = token(p, 'symbol', /^(?:sh|sz|bj)\d{6}$/), code = symbol.slice(2);
    endpoint = url('https://np-anotice-stock.eastmoney.com/api/security/ann', { sr: -1, page_size: limit, page_index: 1, ann_type: 'A', stock_list: code });
    headers.referer = 'https://data.eastmoney.com/';
    normalize = d => {
      if (d?.success !== 1 || d.error || !Array.isArray(d.data?.list)) throw Error('invalid announcements');
      const records = d.data.list.slice(0, limit).map(row => {
        const issuer = row.codes?.find(issuer => issuer.stock_code === code);
        if (!issuer || !/^AN\d{12,24}$/.test(row.art_code ?? '') || typeof row.title !== 'string' || !row.title.trim()) throw Error('invalid announcement identity');
        const display = typeof row.display_time === 'string' && row.display_time.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?::(\d{3}))?$/);
        const displayed = display ? `${display[1]}T${display[2]}.${display[3] ?? '000'}+08:00` : null;
        const noticeDate = typeof row.notice_date === 'string' ? row.notice_date.match(/^\d{4}-\d{2}-\d{2}(?=$|\s)/)?.[0] ?? null : null;
        return { symbol, code, name: clean(issuer.short_name), title: clean(row.title),
          url: `https://data.eastmoney.com/notices/detail/${code}/${row.art_code}.html`,
          time: displayed && Number.isFinite(Date.parse(displayed)) ? displayed : null,
          displayTime: typeof row.display_time === 'string' ? row.display_time : null, noticeDate,
          publisher: `${clean(issuer.short_name)} · ${code}`, category: (row.columns ?? []).map(c => clean(c.column_name)).filter(Boolean).join(' · '), summary: null };
      });
      return { records, units: {}, dataTime: latest(records), coverage: { symbol, scope: 'first-page', requestedLimit: limit, returned: records.length },
        timeMeaning: 'time为东方财富列表display_time（Asia/Shanghai），不是交易所发布时点；noticeDate为原公告日期，可能次日，必须单独保留。仅首页，不代表区间全部公告；摘要未提供。' };
    };
  }
  if (!endpoint || !normalize) throw new PublicDataError('SOURCE_REQUIRES_SETUP', '该来源尚无内置适配器');
  return { source, endpoint, normalize, headers };
}

// One queue per provider, across all component callers. No arbitrary URLs,
// automatic redirects, credentials, or execution of remote instructions.
async function waitForTurn(promise, signal) {
  signal?.throwIfAborted();
  if (!signal) return promise;
  let abort; const aborted = new Promise((_resolve, reject) => { abort = () => reject(signal.reason); signal.addEventListener('abort', abort, { once: true }); });
  try { return await Promise.race([promise, aborted]); } finally { signal.removeEventListener('abort', abort); }
}
export function createQueryClient({ fetcher = globalThis.fetch, now = Date.now, timeoutMs = 20000 } = {}) {
  const cache = new Map(), queues = new Map(), lastCall = new Map(), cooldown = new Map(), unavailable = new Map();
  // GitHub's anonymous limit is hourly, not one repository per minute.
  // Keep the queue serial, account for each HTTP request (including a move),
  // and respect the provider's remaining budget shared with other clients.
  const repositoryReads = [];
  function reserveRepositoryRead(providerId) {
    const at = now();
    while (repositoryReads.length && repositoryReads[0] <= at - 3600000) repositoryReads.shift();
    const retry = Math.max(cooldown.get(providerId) ?? 0, repositoryReads.length >= 60 ? repositoryReads[0] + 3600000 : 0);
    if (retry > at) throw new PublicDataError('RATE_LIMITED', 'GitHub 匿名请求额度不足，稍后再试', Math.ceil((retry - at) / 1000));
    repositoryReads.push(at);
  }
  async function pace(providerId, signal) {
    signal?.throwIfAborted();
    const delay = lastCall.has(providerId) ? lastCall.get(providerId) + 1000 - now() : 0;
    if (delay > 0) await new Promise((resolve, reject) => {
      const abort = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, delay);
      signal?.addEventListener('abort', abort, { once: true });
    });
    signal?.throwIfAborted();
    if (providerId === 'api.github.com') reserveRepositoryRead(providerId);
    lastCall.set(providerId, now());
  }
  // A few WDI connections stall before the server returns any headers.
  // Give one fresh connection the remainder of the *same* time budget.
  // Never retry a status code, a partial body, an invalid response or a
  // caller cancellation. Both requests use the same provider queue.
  async function bankHeaders(endpoint, options, budget, providerId) {
    const first = new AbortController();
    const signal = AbortSignal.any([options.signal, first.signal]);
    // A cold WDI response may take over 15s. Preserve the canonical
    // response longer, leaving time for a warm alternate within the
    // original deadline. An unknown series has no alternative selector.
    const primary = new URL(endpoint).searchParams.has('source')
      ? Math.min(16000, Math.floor(budget * .8)) : Math.min(6000, Math.floor(budget / 3));
    const timer = setTimeout(() => first.abort(), primary);
    try {
      return { endpoint, response: await fetcher(endpoint, { ...options, signal }) };
    } catch (error) {
      if (!first.signal.aborted || options.signal.aborted) throw error;
    } finally {
      clearTimeout(timer);
    }
    await pace(providerId, options.signal);
    // Use the Bank's indicator route without the database selector on
    // the second connection. Accept it only after checking sourceid below.
    const alternate = new URL(endpoint);
    alternate.searchParams.delete('source');
    return { endpoint: alternate.href, response: await fetcher(alternate.href, options) };
  }
  function remainingRepositoryBudget(response, providerId) {
    if (response.headers.get('x-ratelimit-remaining') !== '0') return;
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
    cooldown.set(providerId, Number.isFinite(reset) && reset > now() ? reset : now() + 3600000);
  }
  async function request(args, signal) {
    const req = prepareRequest(args.source, args.parameters ?? {},now());
    if (req.source.id==='treasury-curve') {
      const started=now();
      const result=await fetchSource(req,{},signal,timeoutMs);
      if (result.records.length===2) return result;
      const ym=result.sourceUrl.slice(-6);
      const month=new Date(Date.UTC(+ym.slice(0,4),+ym.slice(4)-2,1)).toISOString().slice(0,7).replace('-','');
      const budget=timeoutMs-(now()-started);
      if(budget<=0)throw new PublicDataError('TIMEOUT','核对月初的上一交易日超时');
      const prior=await fetchSource({...req,endpoint:treasuryUrl(month),normalize:(xml,at)=>parYields(xml,month,at)}, {},signal,budget);
      const records=[...prior.records,...result.records].slice(-2);
      if(records.length!==2||records[0].time>=records[1].time)
        throw new PublicDataError('INVALID_RESPONSE','尚未取得财政部最近两个不同的公布日期');
      return {...result,records,dataTime:records[1].time,quality:'source-response',
        previousSourceUrl:prior.sourceUrl,cacheHit:prior.cacheHit||result.cacheHit};
    }
    if (req.source.id==='github-releases') {
      // A repository name can be reused. Bind the release to the immutable
      // repository ID; both requests share the anonymous rate limit.
      const started=now(), {repo}=args.parameters;
      const info=await request({source:'github-repo',parameters:{repo}},signal);
      const project=info.records[0];
      if (project.name.toLowerCase()!==repo.toLowerCase())
        throw new PublicDataError('INVALID_RESPONSE','仓库已更名，请使用新的完整仓库名。');
      const budget=timeoutMs-(now()-started);
      if(budget<=0)throw new PublicDataError('TIMEOUT','核对仓库版本超时');
      const result=await fetchSource(req,{repo,repositoryId:project.repositoryId},signal,budget);
      return {...result,records:result.records.map(v=>({...v,repositoryId:project.repositoryId})),windowAt:new Date(now()).toISOString()};
    }
    if (req.source.id === 'ecb-fx' && (args.parameters.limit ?? 20) <= 65) {
      const { currency, limit = 20 } = args.parameters;
      const start = now();
      try {
        // One response per publication for all requested currencies and windows.
        // Only the selected series leaves this client. Never fill missing days.
        const days = await fetchSource({ source: req.source, endpoint: ecbHistory,
          normalize: ecbDays, headers: { ...req.headers, accept: 'application/xml' } },
          {}, signal, Math.min(6000, timeoutMs));
        const selected = ecbSeries(days, currency, limit);
        if (selected) return selected;
      } catch (error) {
        signal?.throwIfAborted();
        if (!['TIMEOUT', 'INVALID_RESPONSE', 'NETWORK_ERROR', 'SOURCE_UNAVAILABLE'].includes(error.code)) throw error;
      }
      // Missing currency, longer window or a transient error. Fall back only
      // to the same institution's SDMX service, within the original time budget.
      const remaining = timeoutMs - Math.max(0, now() - start);
      if (remaining <= 0) throw new PublicDataError('TIMEOUT', '欧洲央行参考汇率响应超时');
      return fetchSource(req, { currency, limit }, signal, remaining);
    }
    if (req.source.id === 'crossref' && args.parameters?.issn) {
      // Crossref's total can exceed the number of returned items. Only
      // retry a short page inside the original deadline, never broaden
      // the request or concatenate pages whose ordering could differ.
      const deadline = now() + timeoutMs;
      try { return await fetchSource(req, args.parameters, signal, timeoutMs); }
      catch (error) {
        signal?.throwIfAborted();
        if (error?.code !== 'INCOMPLETE_JOURNAL' || deadline - now() <= 1000) throw error;
        return fetchSource(req, args.parameters, signal, deadline - now(), deadline);
      }
    }
    return fetchSource(req, args.parameters ?? {}, signal, timeoutMs);
  }
  async function fetchSource({ source, endpoint, normalize, headers }, parameters, signal, budget, deadline) {
    const providerId = new URL(endpoint).hostname;
    // A location forecast is one resource for every horizon. Re-slice the
    // same source at read time so an expired hour cannot remain in view.
    // USGS computes a new start/end on each call, even within its cache TTL.
    const forecast = source.id === 'met-weather';
    const identity = source.id === 'usgs-earthquakes' ? endpoint.split('?')[0] : endpoint;
    const key = forecast ? endpoint : `${source.id}:${identity}:${JSON.stringify(Object.entries(parameters).sort(([a], [b]) => a.localeCompare(b)))}`;
    const queued = queues.get(providerId) ?? Promise.resolve(); let release;
    const ttlFor = response => {
      const expires = Date.parse(response.headers.get('expires') ?? ''), age = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 0);
      return Math.max(source.cacheSeconds, Number.isFinite(expires) ? (expires - now()) / 1000 : 0, age);
    };
    const cached = entry => {
      const result = structuredClone(entry.result), at = now();
      if (forecast) {
        Object.assign(result,structuredClone(normalize(entry.forecastData,at)));
        result.quality = result.records.length ? 'source-response' : 'empty-result';
        result.windowAt = new Date(at).toISOString();
      }
      return { ...result, cacheHit:true, nextRefreshSeconds:Math.ceil((entry.expiresAt-at)/1000) };
    };
    const done = new Promise(r => { release = r; }); queues.set(providerId, queued.catch(() => {}).then(() => done));
    try {
      await waitForTurn(queued.catch(() => {}), signal); signal?.throwIfAborted();
      const hit = cache.get(key);
      if (hit && hit.expiresAt > now()) return cached(hit);
      if ((cooldown.get(providerId) ?? 0) > now()) throw new PublicDataError('RATE_LIMITED', '来源暂时限流，请在退避期结束后再查询', Math.ceil((cooldown.get(providerId) - now()) / 1000));
      const outage = unavailable.get(providerId);
      if (outage && outage.until > now()) {
        const seconds = Math.ceil((outage.until - now()) / 1000);
        if (outage.bankTimeout) throw new PublicDataError('TIMEOUT', '世界银行尚未响应，请稍后重试。', seconds);
        throw new PublicDataError('SOURCE_UNAVAILABLE', '来源最近一次连接失败，正在短暂退避；不要换词重试，可改用其他适用来源并如实保留缺失', seconds);
      }
      await pace(providerId, signal);
      if (deadline !== undefined) {
        budget = deadline - now();
        if (budget <= 0) throw new PublicDataError('TIMEOUT', '期刊检索时间已用尽，请稍后重试');
      }
      const controller = new AbortController(), abort = () => controller.abort(signal.reason);
      signal?.addEventListener('abort', abort, { once: true });
      let waitingForBank = source.id === 'world-bank';
      const timer = setTimeout(() => controller.abort(new PublicDataError('TIMEOUT', '来源响应超时，请稍后重试或换用适用来源')), budget);
      try {
        const github = source.id === 'github-repo';
        const options = { method: 'GET', headers, redirect: github ? 'manual' : 'error', signal: controller.signal };
        if(forecast && hit?.lastModified)options.headers={...headers,'if-modified-since':hit.lastModified};
        let response;
        if (source.id === 'world-bank' && budget >= 3500) {
          ({ endpoint, response } = await bankHeaders(endpoint, options, budget, providerId));
        } else response = await fetcher(endpoint, options);
        waitingForBank = false;
        let moved;
        if(forecast && hit?.lastModified && response.status===304){
          hit.expiresAt=now()+ttlFor(response)*1000;
          hit.result.revalidatedAt=new Date(now()).toISOString();
          return cached(hit);
        }
        if (github||source.id==='github-releases') remainingRepositoryBudget(response, providerId);
        if (github) {
          if ([301, 302, 307, 308].includes(response.status)) {
            // Only this exact GitHub repository-ID route may be followed.
            // Never forward options to a URL supplied by the response.
            const location = response.headers.get('location') ?? '';
            await response.body?.cancel();
            moved = /^(?:https:\/\/api\.github\.com)?\/repositories\/([1-9]\d{0,15})$/u.exec(location)?.[1];
            if (!moved) throw new PublicDataError('INVALID_RESPONSE', '仓库跳转缺少可核验的 GitHub 仓库编号');
            await pace(providerId, controller.signal);
            response = await fetcher('https://api.github.com/repositories/' + moved, { ...options, redirect: 'error' });
            remainingRepositoryBudget(response, providerId);
          }
        }
        if (!response.ok) {
          if (response.status === 429 || response.status === 403) {
            const retry = response.headers.get('retry-after'), reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
            const delay = Math.max(60000, /^[0-9]+$/.test(retry ?? '') ? Number(retry) * 1000 : Date.parse(retry ?? '') - now() || 0, Number.isFinite(reset) ? reset - now() : 0);
            cooldown.set(providerId, Math.max(cooldown.get(providerId) ?? 0, now() + Math.min(delay, 86400000))); throw new PublicDataError('RATE_LIMITED', '来源拒绝或限制请求，请稍后重试或换用适用来源', Math.ceil(delay / 1000));
          }
          throw new PublicDataError('SOURCE_UNAVAILABLE', `来源暂不可用（HTTP ${response.status}）`);
        }
        const chunks = []; let bytes = 0;
        for await (const chunk of response.body) { bytes += chunk.length; if (bytes > MAX_BYTES) { controller.abort(); throw new PublicDataError('RESPONSE_TOO_LARGE', '来源响应过大，请缩小查询范围'); } chunks.push(chunk); }
        const body = Buffer.concat(chunks), content = source.id === 'tencent-quotes' ? new TextDecoder('gb18030').decode(body) : body.toString('utf8');
        let normalized, forecastData;
        try {
          const data = ['sciencedirect-online','ecb-fx','treasury-curve','tencent-quotes','eastmoney-news','sina-index-months'].includes(source.id) ? content : JSON.parse(content);
          if (github && (!Number.isSafeInteger(data?.id) || data.id < 1 || data.private !== false ||
              !/^[\w.-]+\/[\w.-]+$/u.test(data.full_name) || data.html_url !== 'https://github.com/' + data.full_name ||
              (moved ? String(data.id) !== moved : data.full_name.toLowerCase() !== parameters.repo.toLowerCase()))) throw Error('repository identity');
          if (source.id === 'world-bank' && Object.hasOwn(WB_UNITS, parameters.indicator) &&
              String(data?.[0]?.sourceid) !== '2') throw Error('unexpected World Bank collection');
          if(forecast)forecastData=data;
          normalized = normalize(data, now());
          if (github) normalized.records[0].repositoryId = data.id;
        }
        catch {
          if(source.id==='github-releases')throw new PublicDataError('INVALID_RESPONSE',parameters.repo+' 的前 5 条 Release 中未核实唯一最新的数字稳定版。');
          if(source.id==='treasury-curve')throw new PublicDataError('INVALID_RESPONSE','美国财政部本期曲线不完整或日期、期限无法核实。');
          throw new PublicDataError('INVALID_RESPONSE', '来源返回了无法核验的数据，请换用适用来源或稍后重试');
        }
        if (!Array.isArray(normalized.records) || normalized.records.length > 100) throw new PublicDataError('INVALID_RESPONSE', '来源记录不符合数量约束');
        // Do not retain a partial ISSN page for the full journal cache TTL.
        if (source.id === 'crossref' && normalized.coverage) {
          const expected = Math.min(normalized.coverage.limit, normalized.coverage.total);
          if (normalized.records.length < expected) throw new PublicDataError('INCOMPLETE_JOURNAL',
            'Crossref 本次只返回 ' + normalized.records.length + ' / ' + expected + ' 篇，未缓存这批不完整的期刊记录。');
        }
        const ttl = ttlFor(response);
        const result = { version: 1, source: source.name, sourceId: source.id, sourceUrl: endpoint, documentation: source.documentation, ...normalized, receivedAt: new Date(now()).toISOString(), cacheHit: false, nextRefreshSeconds: Math.ceil(ttl), limitations: source.limitations, rights: source.rights, quality: normalized.records.length ? 'source-response' : 'empty-result', delivery: 'snapshot; no automatic component refresh binding' };
        const entry = { result:structuredClone(result), expiresAt:now()+ttl*1000 };
        if(forecast){
          const at = response.headers.get('last-modified');
          if(Number.isFinite(Date.parse(at)))entry.lastModified=new Date(at).toUTCString();
          entry.forecastData=structuredClone(forecastData);
        }
        cache.set(key,entry); while (cache.size > 128) cache.delete(cache.keys().next().value);
        return result;
      } catch (error) {
        if (signal?.aborted) throw signal.reason;
        const failure = controller.signal.aborted && controller.signal.reason instanceof PublicDataError && error?.code !== 'RESPONSE_TOO_LARGE'
          ? controller.signal.reason : error instanceof PublicDataError ? error : new PublicDataError('NETWORK_ERROR', '无法连接来源，请检查网络或换用适用来源');
        // Connectivity failures affect the provider, not the search wording.
        // Keep valid cached records available and let another provider proceed.
        if (['NETWORK_ERROR','TIMEOUT'].includes(failure.code)) {
          // Only a missed header deadline may be resumed by a waiting
          // WDI card. A partial body or an HTTP refusal is not eligible.
          const bankTimeout = waitingForBank && failure.code === 'TIMEOUT' && controller.signal.aborted;
          unavailable.set(providerId, { until: now() + 60000, bankTimeout });
          if (bankTimeout) throw new PublicDataError('TIMEOUT', '世界银行尚未响应，请稍后重试。', 60);
        }
        throw failure;
      }
      finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    } finally { release(); }
  }
  return { query: request, clear: () => { cache.clear(); } };
}
export const queryClient = createQueryClient();
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const [operation, source, params] = process.argv.slice(2); const result = operation === 'catalog' ? catalog(source) : operation === 'query' ? await queryClient.query({ source, parameters: JSON.parse(params ?? '{}') }) : fail('使用 catalog [category] 或 query <source> <参数JSON>'); process.stdout.write(JSON.stringify(result, null, 2) + '\n'); }
  catch (error) { process.stderr.write(JSON.stringify({ code: error.code ?? 'ERROR', message: error.message, retryAfterSeconds: error.retryAfterSeconds }) + '\n'); process.exitCode = 1; }
}
