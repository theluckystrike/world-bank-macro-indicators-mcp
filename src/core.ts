// Pure World Bank v2 JSON API logic shared by Cloudflare Worker and stdio transports.
import type { FetchText } from './types.js';

export const REPO = 'world-bank-macro-indicators-mcp';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;

export const WB_BASE = 'https://api.worldbank.org/v2';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

export const DEFAULT_MACRO_INDICATORS: ReadonlyArray<{ id: string; key: string; label: string; unit: string }> = [
  { id: 'NY.GDP.MKTP.CD', key: 'gdp_usd', label: 'GDP (current US$)', unit: 'USD' },
  { id: 'NY.GDP.MKTP.KD.ZG', key: 'gdp_growth_pct', label: 'GDP growth (annual %)', unit: '%' },
  { id: 'NY.GDP.PCAP.CD', key: 'gdp_per_capita_usd', label: 'GDP per capita (current US$)', unit: 'USD' },
  { id: 'FP.CPI.TOTL.ZG', key: 'cpi_inflation_pct', label: 'Inflation, consumer prices (annual %)', unit: '%' },
  { id: 'SL.UEM.TOTL.ZS', key: 'unemployment_pct', label: 'Unemployment, total (% of labor force)', unit: '%' },
  { id: 'GC.DOD.TOTL.GD.ZS', key: 'central_govt_debt_pct_gdp', label: 'Central government debt (% of GDP)', unit: '% of GDP' },
  { id: 'EN.GHG.CO2.PC.CE.AR5', key: 'co2_per_capita_t', label: 'CO2 emissions per capita (t CO2e)', unit: 't CO2e/capita' },
  { id: 'BN.CAB.XOKA.GD.ZS', key: 'current_account_pct_gdp', label: 'Current account balance (% of GDP)', unit: '% of GDP' },
  { id: 'NE.TRD.GNFS.ZS', key: 'trade_pct_gdp', label: 'Trade (% of GDP)', unit: '% of GDP' },
  { id: 'SP.POP.TOTL', key: 'population', label: 'Population, total', unit: 'people' },
];

export const INDICATOR_ALIASES: Record<string, string> = {
  gdp: 'NY.GDP.MKTP.CD',
  gdp_usd: 'NY.GDP.MKTP.CD',
  gdp_growth: 'NY.GDP.MKTP.KD.ZG',
  gdp_per_capita: 'NY.GDP.PCAP.CD',
  gdp_per_capita_ppp: 'NY.GDP.PCAP.PP.CD',
  inflation: 'FP.CPI.TOTL.ZG',
  cpi: 'FP.CPI.TOTL.ZG',
  cpi_inflation: 'FP.CPI.TOTL.ZG',
  unemployment: 'SL.UEM.TOTL.ZS',
  debt: 'GC.DOD.TOTL.GD.ZS',
  debt_pct_gdp: 'GC.DOD.TOTL.GD.ZS',
  govt_debt: 'GC.DOD.TOTL.GD.ZS',
  government_debt: 'GC.DOD.TOTL.GD.ZS',
  co2: 'EN.GHG.CO2.PC.CE.AR5',
  co2_per_capita: 'EN.GHG.CO2.PC.CE.AR5',
  emissions: 'EN.GHG.CO2.PC.CE.AR5',
  current_account: 'BN.CAB.XOKA.GD.ZS',
  trade: 'NE.TRD.GNFS.ZS',
  trade_pct_gdp: 'NE.TRD.GNFS.ZS',
  exports_pct_gdp: 'NE.EXP.GNFS.ZS',
  imports_pct_gdp: 'NE.IMP.GNFS.ZS',
  fdi: 'BX.KLT.DINV.WD.GD.ZS',
  fdi_pct_gdp: 'BX.KLT.DINV.WD.GD.ZS',
  renewable_energy: 'EG.FEC.RNEW.ZS',
  renewable_energy_pct: 'EG.FEC.RNEW.ZS',
  population: 'SP.POP.TOTL',
  life_expectancy: 'SP.DYN.LE00.IN',
  rd_pct_gdp: 'GB.XPD.RSDV.GD.ZS',
};

export const TOPIC_ALIASES: Record<string, string> = {
  agriculture: '1',
  aid: '2',
  economy: '3',
  macro: '3',
  macroeconomics: '3',
  growth: '3',
  education: '4',
  energy: '5',
  mining: '5',
  environment: '6',
  finance: '7',
  financial: '7',
  health: '8',
  infrastructure: '9',
  labor: '10',
  social: '10',
  poverty: '11',
  private_sector: '12',
  public_sector: '13',
  fiscal: '13',
  science: '14',
  technology: '14',
  social_development: '15',
  urban: '16',
  gender: '17',
  climate: '19',
  climate_change: '19',
  esg: '19',
  external_debt: '20',
  trade: '21',
};

interface WbMeta {
  page?: number;
  pages?: number;
  per_page?: number | string;
  total?: number;
  lastupdated?: string;
}

interface WbObservationRow {
  indicator?: { id?: string; value?: string };
  country?: { id?: string; value?: string };
  countryiso3code?: string;
  date?: string;
  value?: number | null;
  unit?: string;
  obs_status?: string;
  decimal?: number;
}

interface WbCountryRow {
  id?: string;
  iso2Code?: string;
  name?: string;
  region?: { id?: string; iso2code?: string; value?: string };
  incomeLevel?: { id?: string; iso2code?: string; value?: string };
  lendingType?: { id?: string; iso2code?: string; value?: string };
  capitalCity?: string;
  longitude?: string;
  latitude?: string;
}

interface WbIndicatorRow {
  id?: string;
  name?: string;
  unit?: string;
  source?: { id?: string; value?: string };
  sourceNote?: string;
  sourceOrganization?: string;
  topics?: Array<{ id?: string; value?: string }>;
}

export function resolveIndicatorCode(input: string): string {
  const raw = input.trim();
  if (!raw) throw new InputError('Indicator code or alias is required.');
  const alias = INDICATOR_ALIASES[raw.toLowerCase().replace(/[\s-]+/g, '_')];
  if (alias) return alias;
  if (!/^[A-Za-z0-9._-]+$/.test(raw)) {
    throw new InputError(`Invalid World Bank indicator code "${raw}". Use a code like NY.GDP.MKTP.CD or an alias like gdp, inflation, co2_per_capita.`);
  }
  return raw;
}

export function parseWbEnvelope<T>(raw: string, context: string): { meta: WbMeta; rows: T[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON from World Bank API (${context}).`);
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error(`Unexpected response structure from World Bank API (${context}).`);
  }
  const first = parsed[0] as Record<string, unknown>;
  if (first && Array.isArray(first.message) && first.message.length > 0) {
    const m = first.message[0] as { id?: string; key?: string; value?: string };
    const detail = [m.key, m.value].filter(Boolean).join(': ') || 'Invalid request';
    if (m.id === '120' || m.id === '110' || m.id === '112') {
      throw new InputError(`World Bank rejected ${context}: ${detail}`);
    }
    throw new Error(`World Bank API error (${m.id ?? 'unknown'}): ${detail}`);
  }
  const meta = (first ?? {}) as WbMeta;
  const rows = Array.isArray(parsed[1]) ? (parsed[1] as T[]) : [];
  return { meta, rows };
}

export function formatMetricValue(indicatorId: string, value: number | null): string {
  if (value === null || Number.isNaN(value)) return 'n/a';
  if (indicatorId === 'NY.GDP.MKTP.CD') {
    if (Math.abs(value) >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
    if (Math.abs(value) >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
    if (Math.abs(value) >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
    return `$${value.toFixed(0)}`;
  }
  if (indicatorId === 'NY.GDP.PCAP.CD' || indicatorId === 'NY.GDP.PCAP.PP.CD') {
    return `$${Math.round(value).toLocaleString('en-US')}`;
  }
  if (indicatorId === 'SP.POP.TOTL') {
    if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
    if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
    return Math.round(value).toLocaleString('en-US');
  }
  if (indicatorId.endsWith('.ZG') || indicatorId.endsWith('.ZS')) {
    return `${value.toFixed(2)}%`;
  }
  if (indicatorId === 'EN.GHG.CO2.PC.CE.AR5') {
    return `${value.toFixed(2)} t CO2e/capita`;
  }
  if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function normalizeCountryRecord(row: WbCountryRow) {
  const regionName = (row.region?.value ?? '').trim();
  const incomeName = (row.incomeLevel?.value ?? '').trim();
  return {
    iso3: (row.id ?? '').trim(),
    iso2: (row.iso2Code ?? '').trim(),
    name: (row.name ?? '').trim(),
    region: regionName,
    region_code: (row.region?.id ?? '').trim(),
    income_level: incomeName,
    income_code: (row.incomeLevel?.id ?? '').trim(),
    lending_type: (row.lendingType?.value ?? '').trim(),
    capital: (row.capitalCity ?? '').trim() || null,
    is_aggregate: regionName.toLowerCase() === 'aggregates',
  };
}

async function fetchAllCountries(fetchText: FetchText) {
  const url = `${WB_BASE}/country?format=json&per_page=400`;
  const raw = await fetchText(url, { cacheTtl: 86400 });
  const { rows } = parseWbEnvelope<WbCountryRow>(raw, 'country catalog');
  return rows.map(normalizeCountryRecord);
}

export async function resolveCountryCode(fetchText: FetchText, input: string): Promise<string> {
  const trimmed = input.trim();
  if (!trimmed) throw new InputError('Country code or name is required.');
  if (/^[A-Za-z0-9]{2,3}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const countries = await fetchAllCountries(fetchText);
  const needle = trimmed.toLowerCase();
  const exact = countries.find((c) => c.name.toLowerCase() === needle);
  if (exact) return exact.iso3;
  const starts = countries.find((c) => !c.is_aggregate && c.name.toLowerCase().startsWith(needle));
  if (starts) return starts.iso3;
  const partial = countries.find((c) => !c.is_aggregate && c.name.toLowerCase().includes(needle))
    ?? countries.find((c) => c.name.toLowerCase().includes(needle));
  if (partial) return partial.iso3;
  throw new InputError(`Could not find World Bank country or aggregate matching "${trimmed}". Try an ISO2/ISO3 code like US, DE, JP, or call wb_search_countries.`);
}

export async function wbCountryMacro(
  fetchText: FetchText,
  args: {
    country: string;
    indicators?: string[];
  }
) {
  if (!args.country || !args.country.trim()) {
    throw new InputError('Parameter "country" is required (e.g. "US", "DEU", "Japan").');
  }
  const code = await resolveCountryCode(fetchText, args.country);
  const indicatorIds =
    args.indicators && args.indicators.length > 0
      ? args.indicators.slice(0, 15).map(resolveIndicatorCode)
      : DEFAULT_MACRO_INDICATORS.map((d) => d.id);

  const metaUrl = `${WB_BASE}/country/${encodeURIComponent(code)}?format=json`;
  const joined = indicatorIds.join(';');
  const dataUrl =
    indicatorIds.length === 1
      ? `${WB_BASE}/country/${encodeURIComponent(code)}/indicator/${encodeURIComponent(joined)}?format=json&mrnev=1&per_page=10`
      : `${WB_BASE}/country/${encodeURIComponent(code)}/indicator/${encodeURIComponent(joined)}?format=json&source=2&mrnev=1&per_page=60`;

  const [metaRaw, dataRaw] = await Promise.all([
    fetchText(metaUrl, { cacheTtl: 86400 }),
    fetchText(dataUrl, { cacheTtl: 3600 }),
  ]);

  const countryParsed = parseWbEnvelope<WbCountryRow>(metaRaw, `country "${code}"`);
  if (countryParsed.rows.length === 0) {
    throw new InputError(`No World Bank country profile found for "${code}".`);
  }
  const profile = normalizeCountryRecord(countryParsed.rows[0]);
  const obsParsed = parseWbEnvelope<WbObservationRow>(dataRaw, `macro snapshot for "${code}"`);

  const byIndicator = new Map<string, WbObservationRow>();
  for (const row of obsParsed.rows) {
    const id = row.indicator?.id;
    if (!id) continue;
    const prev = byIndicator.get(id);
    if (!prev || Number(row.date ?? 0) > Number(prev.date ?? 0)) {
      byIndicator.set(id, row);
    }
  }

  const metrics = indicatorIds.map((id) => {
    const row = byIndicator.get(id);
    const preset = DEFAULT_MACRO_INDICATORS.find((d) => d.id === id);
    const val = typeof row?.value === 'number' ? row.value : null;
    return {
      indicator_id: id,
      key: preset?.key ?? id,
      name: row?.indicator?.value ?? preset?.label ?? id,
      year: row?.date ?? null,
      value: val,
      formatted: formatMetricValue(id, val),
    };
  });

  const highlights: string[] = [];
  const gdp = metrics.find((m) => m.indicator_id === 'NY.GDP.MKTP.CD' && m.value !== null);
  const growth = metrics.find((m) => m.indicator_id === 'NY.GDP.MKTP.KD.ZG' && m.value !== null);
  const cpi = metrics.find((m) => m.indicator_id === 'FP.CPI.TOTL.ZG' && m.value !== null);
  const debt = metrics.find((m) => m.indicator_id === 'GC.DOD.TOTL.GD.ZS' && m.value !== null);
  const co2 = metrics.find((m) => m.indicator_id === 'EN.GHG.CO2.PC.CE.AR5' && m.value !== null);
  if (gdp) highlights.push(`GDP ${gdp.formatted} (${gdp.year})`);
  if (growth) highlights.push(`growth ${growth.formatted} (${growth.year})`);
  if (cpi) highlights.push(`CPI ${cpi.formatted} (${cpi.year})`);
  if (debt) highlights.push(`debt ${debt.formatted} (${debt.year})`);
  if (co2) highlights.push(`CO2 ${co2.formatted} (${co2.year})`);

  const fallbackHighlight = metrics
    .filter((m) => m.value !== null)
    .slice(0, 3)
    .map((m) => `${m.name}: ${m.formatted} (${m.year})`);

  const summaryParts = highlights.length > 0 ? highlights : fallbackHighlight;
  const summary = `${profile.name} (${profile.iso3}, ${profile.income_level || profile.region}) macro snapshot: ${summaryParts.length > 0 ? summaryParts.join(', ') : 'no recent non-empty observations returned'}.`;

  return {
    summary,
    source: 'World Bank Open Data API v2',
    last_updated: obsParsed.meta.lastupdated ?? null,
    country: profile,
    metrics,
  };
}

export async function wbIndicatorSeries(
  fetchText: FetchText,
  args: {
    country: string;
    indicator: string;
    start_year?: number;
    end_year?: number;
    most_recent?: number;
  }
) {
  if (!args.country || !args.country.trim()) {
    throw new InputError('Parameter "country" is required (e.g. "US", "DE", "WLD").');
  }
  const code = await resolveCountryCode(fetchText, args.country);
  const indicatorId = resolveIndicatorCode(args.indicator);

  if (args.start_year && args.end_year && args.start_year > args.end_year) {
    throw new InputError('start_year must be less than or equal to end_year.');
  }

  const params = new URLSearchParams({ format: 'json', per_page: '100' });
  if (args.start_year || args.end_year) {
    const s = args.start_year ?? 1960;
    const e = args.end_year ?? new Date().getUTCFullYear();
    params.set('date', `${s}:${e}`);
  } else {
    const mrnev = Math.min(50, Math.max(1, args.most_recent ?? 15));
    params.set('mrnev', String(mrnev));
  }

  const url = `${WB_BASE}/country/${encodeURIComponent(code)}/indicator/${encodeURIComponent(indicatorId)}?${params.toString()}`;
  const raw = await fetchText(url, { cacheTtl: 3600 });
  const { meta, rows } = parseWbEnvelope<WbObservationRow>(raw, `series ${indicatorId} for ${code}`);

  const observations = rows
    .filter((r) => typeof r.value === 'number' && r.date)
    .map((r) => ({
      year: Number(r.date),
      value: r.value as number,
      formatted: formatMetricValue(indicatorId, r.value as number),
    }))
    .sort((a, b) => a.year - b.year);

  const firstRow = rows[0];
  const countryName = firstRow?.country?.value ?? code;
  const countryIso3 = firstRow?.countryiso3code || code;
  const indicatorName = firstRow?.indicator?.value ?? indicatorId;

  const earliest = observations.length > 0 ? observations[0] : null;
  const latest = observations.length > 0 ? observations[observations.length - 1] : null;
  const changeAbs = earliest && latest && observations.length >= 2 ? Number((latest.value - earliest.value).toFixed(4)) : null;
  const changePct =
    earliest && latest && observations.length >= 2 && earliest.value !== 0
      ? Number((((latest.value - earliest.value) / Math.abs(earliest.value)) * 100).toFixed(2))
      : null;

  const summary =
    latest && earliest
      ? `${countryName} (${countryIso3}) ${indicatorName}: latest ${latest.formatted} in ${latest.year} (${observations.length} observations from ${earliest.year} to ${latest.year}${changePct !== null ? `, ${changePct >= 0 ? '+' : ''}${changePct}% over period` : ''}).`
      : `No non-empty observations found for ${indicatorName} (${indicatorId}) in ${countryName} (${code}).`;

  return {
    summary,
    source: 'World Bank Open Data API v2',
    last_updated: meta.lastupdated ?? null,
    country: { code: countryIso3, name: countryName },
    indicator: { id: indicatorId, name: indicatorName },
    count: observations.length,
    earliest,
    latest,
    period_change: changeAbs,
    period_change_pct: changePct,
    observations,
  };
}

export async function wbCompareCountries(
  fetchText: FetchText,
  args: {
    countries: string[];
    indicators: string[];
    year?: number;
  }
) {
  if (!Array.isArray(args.countries) || args.countries.length < 2) {
    throw new InputError('Provide at least 2 countries in "countries" (e.g. ["US", "DE", "JP"]).');
  }
  if (args.countries.length > 15) {
    throw new InputError('Maximum 15 countries per comparison.');
  }
  if (!Array.isArray(args.indicators) || args.indicators.length < 1) {
    throw new InputError('Provide at least 1 indicator in "indicators" (e.g. ["gdp", "inflation"]).');
  }
  if (args.indicators.length > 6) {
    throw new InputError('Maximum 6 indicators per comparison.');
  }

  const codes = await Promise.all(args.countries.map((c) => resolveCountryCode(fetchText, c)));
  const uniqueCodes = [...new Set(codes)];
  const indicatorIds = [...new Set(args.indicators.map(resolveIndicatorCode))];

  const params = new URLSearchParams({
    format: 'json',
    per_page: String(Math.max(100, uniqueCodes.length * indicatorIds.length * 2)),
  });
  if (args.year) {
    params.set('date', String(args.year));
  } else {
    params.set('mrnev', '1');
  }
  if (indicatorIds.length > 1) {
    params.set('source', '2');
  }

  const url = `${WB_BASE}/country/${encodeURIComponent(uniqueCodes.join(';'))}/indicator/${encodeURIComponent(indicatorIds.join(';'))}?${params.toString()}`;
  const raw = await fetchText(url, { cacheTtl: 3600 });
  const { meta, rows } = parseWbEnvelope<WbObservationRow>(raw, 'country comparison');

  const indicatorNames = new Map<string, string>();
  const countryNames = new Map<string, string>();
  const matrix: Record<
    string,
    { country_iso3: string; country_name: string; values: Record<string, { year: string | null; value: number | null; formatted: string }> }
  > = {};

  for (const row of rows) {
    const iso3 = (row.countryiso3code || row.country?.id || '').trim();
    const cname = (row.country?.value || iso3).trim();
    const indId = (row.indicator?.id || '').trim();
    const indName = (row.indicator?.value || indId).trim();
    if (!iso3 || !indId) continue;
    indicatorNames.set(indId, indName);
    countryNames.set(iso3, cname);
    if (!matrix[iso3]) {
      matrix[iso3] = { country_iso3: iso3, country_name: cname, values: {} };
    }
    const existing = matrix[iso3].values[indId];
    const val = typeof row.value === 'number' ? row.value : null;
    if (!existing || (existing.value === null && val !== null) || Number(row.date ?? 0) > Number(existing.year ?? 0)) {
      matrix[iso3].values[indId] = {
        year: row.date ?? null,
        value: val,
        formatted: formatMetricValue(indId, val),
      };
    }
  }

  const rankings = indicatorIds.map((indId) => {
    const entries = Object.values(matrix)
      .map((entry) => {
        const cell = entry.values[indId];
        return {
          country_iso3: entry.country_iso3,
          country_name: entry.country_name,
          year: cell?.year ?? null,
          value: cell?.value ?? null,
          formatted: cell?.formatted ?? 'n/a',
        };
      })
      .sort((a, b) => {
        if (a.value === null && b.value === null) return 0;
        if (a.value === null) return 1;
        if (b.value === null) return -1;
        return b.value - a.value;
      });
    return {
      indicator_id: indId,
      indicator_name: indicatorNames.get(indId) ?? indId,
      ranked: entries,
    };
  });

  const leadBits = rankings.slice(0, 2).map((r) => {
    const top = r.ranked.filter((x) => x.value !== null).slice(0, 3);
    if (top.length === 0) return `${r.indicator_name}: no data`;
    return `${r.indicator_name}: ${top.map((t) => `${t.country_iso3} ${t.formatted} (${t.year})`).join(', ')}`;
  });

  const summary = `Compared ${Object.keys(matrix).length} economies across ${indicatorIds.length} indicator(s)${args.year ? ` for ${args.year}` : ' (latest available)'}. ${leadBits.join(' | ')}.`;

  return {
    summary,
    source: 'World Bank Open Data API v2',
    last_updated: meta.lastupdated ?? null,
    year_filter: args.year ?? 'latest_non_empty',
    countries: Object.values(matrix),
    rankings,
  };
}

export async function wbSearchIndicators(
  fetchText: FetchText,
  args: {
    query?: string;
    topic?: string;
    indicator_id?: string;
    limit?: number;
  }
) {
  const limit = Math.min(25, Math.max(1, args.limit ?? 10));

  if (args.indicator_id && args.indicator_id.trim()) {
    const id = resolveIndicatorCode(args.indicator_id);
    const url = `${WB_BASE}/indicator/${encodeURIComponent(id)}?format=json`;
    const raw = await fetchText(url, { cacheTtl: 86400 });
    const { rows } = parseWbEnvelope<WbIndicatorRow>(raw, `indicator "${id}"`);
    const items = rows.map((r) => ({
      id: r.id ?? id,
      name: r.name ?? '',
      source: r.source?.value ?? '',
      topics: (r.topics ?? []).map((t) => (t.value ?? '').trim()).filter(Boolean),
      source_note: (r.sourceNote ?? '').trim().slice(0, 600),
      source_organization: (r.sourceOrganization ?? '').trim(),
    }));
    const summary =
      items.length > 0
        ? `Indicator ${items[0].id}: ${items[0].name} (${items[0].source || 'World Bank'}).`
        : `No World Bank indicator found with ID "${id}".`;
    return {
      summary,
      source: 'World Bank Open Data API v2',
      total_matches: items.length,
      returned: items.length,
      indicators: items,
    };
  }

  let topicId: string | undefined;
  if (args.topic && args.topic.trim()) {
    const t = args.topic.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (/^\d+$/.test(t)) {
      topicId = t;
    } else if (TOPIC_ALIASES[t]) {
      topicId = TOPIC_ALIASES[t];
    } else {
      throw new InputError(
        `Unknown topic "${args.topic}". Use a topic name like economy, climate, finance, trade, energy, health, poverty, fiscal, or a numeric topic ID (1-21).`
      );
    }
  }

  const url = topicId
    ? `${WB_BASE}/topic/${encodeURIComponent(topicId)}/indicator?format=json&per_page=1000`
    : `${WB_BASE}/source/2/indicator?format=json&per_page=2000`;

  const raw = await fetchText(url, { cacheTtl: 86400 });
  const { rows } = parseWbEnvelope<WbIndicatorRow>(raw, 'indicator search');

  const terms = (args.query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const scored = rows
    .map((r) => {
      const id = (r.id ?? '').trim();
      const name = (r.name ?? '').trim();
      const note = (r.sourceNote ?? '').trim();
      const hay = `${id} ${name} ${note}`.toLowerCase();
      if (terms.length > 0 && !terms.every((term) => hay.includes(term))) {
        return null;
      }
      let score = 0;
      const nameLower = name.toLowerCase();
      const idLower = id.toLowerCase();
      for (const term of terms) {
        if (idLower === term) score += 20;
        else if (idLower.includes(term)) score += 10;
        if (nameLower.includes(term)) score += 8;
        else score += 2;
      }
      if (r.source?.id === '2') score += 3;
      return { row: r, score };
    })
    .filter((x): x is { row: WbIndicatorRow; score: number } => x !== null)
    .sort((a, b) => b.score - a.score || (a.row.name ?? '').localeCompare(b.row.name ?? ''));

  const sliced = scored.slice(0, limit).map(({ row }) => ({
    id: (row.id ?? '').trim(),
    name: (row.name ?? '').trim(),
    source: row.source?.value ?? '',
    topics: (row.topics ?? []).map((t) => (t.value ?? '').trim()).filter(Boolean),
    source_note: (row.sourceNote ?? '').trim().slice(0, 320),
  }));

  const summary =
    sliced.length > 0
      ? `Found ${scored.length} World Bank indicator(s); returning ${sliced.length}. Top match: ${sliced[0].id} (${sliced[0].name}).`
      : `No World Bank indicators matched${args.query ? ` query "${args.query}"` : ''}${args.topic ? ` in topic "${args.topic}"` : ''}.`;

  return {
    summary,
    source: 'World Bank Open Data API v2',
    total_matches: scored.length,
    returned: sliced.length,
    indicators: sliced,
  };
}

export async function wbSearchCountries(
  fetchText: FetchText,
  args: {
    query?: string;
    region?: string;
    income_level?: string;
    include_aggregates?: boolean;
    limit?: number;
  }
) {
  const limit = Math.min(50, Math.max(1, args.limit ?? 20));
  const includeAggregates = args.include_aggregates ?? false;
  const all = await fetchAllCountries(fetchText);

  const q = (args.query ?? '').trim().toLowerCase();
  const regionFilter = (args.region ?? '').trim().toLowerCase();
  const incomeFilter = (args.income_level ?? '').trim().toLowerCase();

  const filtered = all.filter((c) => {
    if (!includeAggregates && c.is_aggregate) return false;
    if (q) {
      const hay = `${c.iso3} ${c.iso2} ${c.name} ${c.capital ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (regionFilter) {
      const rHay = `${c.region} ${c.region_code}`.toLowerCase();
      if (!rHay.includes(regionFilter)) return false;
    }
    if (incomeFilter) {
      const iHay = `${c.income_level} ${c.income_code}`.toLowerCase();
      if (!iHay.includes(incomeFilter)) return false;
    }
    return true;
  });

  const returned = filtered.slice(0, limit);
  const summary =
    returned.length > 0
      ? `Found ${filtered.length} World Bank ${includeAggregates ? 'economies/aggregates' : 'countries'}; returning ${returned.length}. First match: ${returned[0].name} (${returned[0].iso3}, ${returned[0].income_level || returned[0].region}).`
      : 'No World Bank countries matched the requested filters.';

  return {
    summary,
    source: 'World Bank Open Data API v2',
    total_matches: filtered.length,
    returned: returned.length,
    countries: returned,
  };
}
