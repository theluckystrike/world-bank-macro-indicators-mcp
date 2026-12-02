import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  InputError,
  wbCompareCountries,
  wbCountryMacro,
  wbIndicatorSeries,
  wbSearchCountries,
  wbSearchIndicators,
} from '../dist/core.js';

const MOCK_COUNTRIES = [
  { page: 1, pages: 1, per_page: '400', total: 4 },
  [
    {
      id: 'USA',
      iso2Code: 'US',
      name: 'United States',
      region: { id: 'NAC', iso2code: 'XU', value: 'North America' },
      incomeLevel: { id: 'HIC', iso2code: 'XD', value: 'High income' },
      lendingType: { id: 'LNX', iso2code: 'XX', value: 'Not classified' },
      capitalCity: 'Washington D.C.',
    },
    {
      id: 'DEU',
      iso2Code: 'DE',
      name: 'Germany',
      region: { id: 'ECS', iso2code: 'Z7', value: 'Europe & Central Asia' },
      incomeLevel: { id: 'HIC', iso2code: 'XD', value: 'High income' },
      lendingType: { id: 'LNX', iso2code: 'XX', value: 'Not classified' },
      capitalCity: 'Berlin',
    },
    {
      id: 'JPN',
      iso2Code: 'JP',
      name: 'Japan',
      region: { id: 'EAS', iso2code: 'Z4', value: 'East Asia & Pacific' },
      incomeLevel: { id: 'HIC', iso2code: 'XD', value: 'High income' },
      lendingType: { id: 'LNX', iso2code: 'XX', value: 'Not classified' },
      capitalCity: 'Tokyo',
    },
    {
      id: 'WLD',
      iso2Code: '1W',
      name: 'World',
      region: { id: 'NA', iso2code: 'NA', value: 'Aggregates' },
      incomeLevel: { id: 'NA', iso2code: 'NA', value: 'Aggregates' },
      lendingType: { id: '', iso2code: '', value: 'Aggregates' },
      capitalCity: '',
    },
  ],
];

test('wbCountryMacro returns structured macro and ESG snapshot', async () => {
  const fetchMock = async (url) => {
    if (url.includes('/country/US?')) {
      return JSON.stringify([{ page: 1, pages: 1, total: 1 }, [MOCK_COUNTRIES[1][0]]]);
    }
    if (url.includes('/country/US/indicator/')) {
      return JSON.stringify([
        { page: 1, pages: 1, total: 3, lastupdated: '2026-11-11' },
        [
          { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' }, country: { id: 'US', value: 'United States' }, countryiso3code: 'USA', date: '2025', value: 30769700000000 },
          { indicator: { id: 'FP.CPI.TOTL.ZG', value: 'Inflation, consumer prices (annual %)' }, country: { id: 'US', value: 'United States' }, countryiso3code: 'USA', date: '2024', value: 2.95 },
          { indicator: { id: 'EN.GHG.CO2.PC.CE.AR5', value: 'CO2 emissions per capita' }, country: { id: 'US', value: 'United States' }, countryiso3code: 'USA', date: '2024', value: 13.62 },
        ],
      ]);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const res = await wbCountryMacro(fetchMock, { country: 'US' });
  assert.equal(res.country.iso3, 'USA');
  assert.equal(res.metrics.length, 10);
  const gdp = res.metrics.find((m) => m.indicator_id === 'NY.GDP.MKTP.CD');
  assert.equal(gdp.formatted, '$30.77T');
  assert.match(res.summary, /United States \(USA/);
  assert.match(res.summary, /\$30\.77T/);
});

test('wbIndicatorSeries resolves alias, sorts observations, and computes period change', async () => {
  const fetchMock = async (url) => {
    assert.match(url, /\/country\/DE\/indicator\/FP\.CPI\.TOTL\.ZG\?/);
    return JSON.stringify([
      { page: 1, pages: 1, total: 3, lastupdated: '2026-11-11' },
      [
        { indicator: { id: 'FP.CPI.TOTL.ZG', value: 'Inflation, consumer prices (annual %)' }, country: { id: 'DE', value: 'Germany' }, countryiso3code: 'DEU', date: '2025', value: 2.17 },
        { indicator: { id: 'FP.CPI.TOTL.ZG', value: 'Inflation, consumer prices (annual %)' }, country: { id: 'DE', value: 'Germany' }, countryiso3code: 'DEU', date: '2023', value: 5.95 },
        { indicator: { id: 'FP.CPI.TOTL.ZG', value: 'Inflation, consumer prices (annual %)' }, country: { id: 'DE', value: 'Germany' }, countryiso3code: 'DEU', date: '2024', value: null },
      ],
    ]);
  };

  const res = await wbIndicatorSeries(fetchMock, { country: 'DE', indicator: 'inflation', start_year: 2023, end_year: 2025 });
  assert.equal(res.count, 2);
  assert.equal(res.observations[0].year, 2023);
  assert.equal(res.observations[1].year, 2025);
  assert.equal(res.latest.formatted, '2.17%');
  assert.ok(res.period_change < 0);
  assert.match(res.summary, /Germany \(DEU\)/);
});

test('wbCompareCountries ranks economies across multiple indicators', async () => {
  const fetchMock = async (url) => {
    assert.match(url, /\/country\/US%3BDE%3BJP\/indicator\/NY\.GDP\.MKTP\.CD%3BFP\.CPI\.TOTL\.ZG\?/);
    assert.match(url, /source=2/);
    return JSON.stringify([
      { page: 1, pages: 1, total: 6, lastupdated: '2026-11-11' },
      [
        { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' }, country: { id: 'DE', value: 'Germany' }, countryiso3code: 'DEU', date: '2025', value: 5050922925047 },
        { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' }, country: { id: 'JP', value: 'Japan' }, countryiso3code: 'JPN', date: '2025', value: 4435162999976 },
        { indicator: { id: 'NY.GDP.MKTP.CD', value: 'GDP (current US$)' }, country: { id: 'US', value: 'United States' }, countryiso3code: 'USA', date: '2025', value: 30769700000000 },
        { indicator: { id: 'FP.CPI.TOTL.ZG', value: 'Inflation, consumer prices (annual %)' }, country: { id: 'DE', value: 'Germany' }, countryiso3code: 'DEU', date: '2025', value: 2.17 },
        { indicator: { id: 'FP.CPI.TOTL.ZG', value: 'Inflation, consumer prices (annual %)' }, country: { id: 'JP', value: 'Japan' }, countryiso3code: 'JPN', date: '2025', value: 3.17 },
        { indicator: { id: 'FP.CPI.TOTL.ZG', value: 'Inflation, consumer prices (annual %)' }, country: { id: 'US', value: 'United States' }, countryiso3code: 'USA', date: '2024', value: 2.95 },
      ],
    ]);
  };

  const res = await wbCompareCountries(fetchMock, {
    countries: ['US', 'DE', 'JP'],
    indicators: ['gdp', 'inflation'],
  });
  assert.equal(res.countries.length, 3);
  assert.equal(res.rankings.length, 2);
  assert.equal(res.rankings[0].ranked[0].country_iso3, 'USA');
  assert.equal(res.rankings[1].ranked[0].country_iso3, 'JPN');
  assert.match(res.summary, /Compared 3 economies/);
});

test('wbSearchIndicators filters WDI catalog and handles exact indicator lookup', async () => {
  const fetchMock = async (url) => {
    if (url.includes('/topic/19/indicator')) {
      return JSON.stringify([
        { page: 1, pages: 1, total: 2 },
        [
          {
            id: 'EN.GHG.CO2.PC.CE.AR5',
            name: 'Carbon dioxide (CO2) emissions excluding LULUCF per capita',
            source: { id: '2', value: 'World Development Indicators' },
            sourceNote: 'Per capita CO2 emissions from fossil fuels.',
            topics: [{ id: '19', value: 'Climate Change' }],
          },
          {
            id: 'EG.FEC.RNEW.ZS',
            name: 'Renewable energy consumption (% of total final energy consumption)',
            source: { id: '2', value: 'World Development Indicators' },
            sourceNote: 'Share of renewable energy.',
            topics: [{ id: '19', value: 'Climate Change' }],
          },
        ],
      ]);
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const res = await wbSearchIndicators(fetchMock, { query: 'CO2', topic: 'climate', limit: 5 });
  assert.equal(res.total_matches, 1);
  assert.equal(res.indicators[0].id, 'EN.GHG.CO2.PC.CE.AR5');
});

test('wbSearchCountries excludes aggregates by default and filters by region/income', async () => {
  const fetchMock = async () => JSON.stringify(MOCK_COUNTRIES);

  const res = await wbSearchCountries(fetchMock, { income_level: 'HIC' });
  assert.equal(res.total_matches, 3);
  assert.ok(res.countries.every((c) => !c.is_aggregate));

  const withAgg = await wbSearchCountries(fetchMock, { query: 'World', include_aggregates: true });
  assert.equal(withAgg.total_matches, 1);
  assert.equal(withAgg.countries[0].iso3, 'WLD');
});

test('rejects invalid inputs and World Bank parameter error payloads as InputError', async () => {
  const errFetch = async () =>
    JSON.stringify([{ message: [{ id: '120', key: 'Invalid value', value: 'The provided parameter value is not valid' }] }]);

  await assert.rejects(wbCompareCountries(errFetch, { countries: ['US'], indicators: ['gdp'] }), InputError);
  await assert.rejects(wbIndicatorSeries(errFetch, { country: 'ZZZ', indicator: 'gdp' }), InputError);
  await assert.rejects(wbSearchIndicators(errFetch, { topic: 'not_a_real_topic' }), InputError);
});
