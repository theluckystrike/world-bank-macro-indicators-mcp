// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  BUNDLE_URL,
  CHECK_URL,
  FREE_SERVERS_URL,
  InputError,
  REPO,
  SERVICES_URL,
  wbCompareCountries,
  wbCountryMacro,
  wbIndicatorSeries,
  wbSearchCountries,
  wbSearchIndicators,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'world-bank-macro-indicators',
  metaDescription:
    'Live World Bank MCP server for global macroeconomic, finance, and ESG indicators (GDP, CPI inflation, unemployment, central government debt, CO2 emissions) across 200+ economies. Free keyless hosted endpoint.',
  intro:
    'Live global macroeconomic, fiscal, and ESG indicators (GDP, GDP per capita, CPI inflation, unemployment, government debt, CO2 emissions, and cross-country comparisons) across 200+ economies, read directly from the official World Bank v2 JSON API.',
};

export const TOOL_INFO = [
  {
    name: 'wb_country_macro',
    blurb: 'Fetch a country macroeconomic, fiscal, and ESG snapshot (GDP, growth, GDP per capita, CPI inflation, unemployment, debt, CO2 per capita, current account, trade, population).',
  },
  {
    name: 'wb_indicator_series',
    blurb: 'Retrieve a historical time series for any World Bank indicator code or friendly alias for a country or regional aggregate.',
  },
  {
    name: 'wb_compare_countries',
    blurb: 'Compare 2 to 15 countries or regional aggregates side by side across up to 6 macroeconomic, finance, or ESG indicators.',
  },
  {
    name: 'wb_search_indicators',
    blurb: 'Search the official World Bank World Development Indicators (WDI) catalog by keyword, topic, or exact indicator ID.',
  },
  {
    name: 'wb_search_countries',
    blurb: 'Search and filter over 200 economies and regional aggregates by name, ISO code, geographic region, or income level.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream World Bank API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => unknown) => async (a: A) => {
  try {
    return ok((await fn(a)) as any);
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION, websiteUrl: FREE_SERVERS_URL } as any, {
    instructions:
      'Live global macroeconomic, fiscal, and ESG indicators across 200+ economies from the official World Bank v2 JSON API (no API key required). ' +
      'Use wb_country_macro for a country macro and ESG dashboard, wb_indicator_series for historical time series, ' +
      'wb_compare_countries for side-by-side peer economy rankings, wb_search_indicators to discover World Development Indicator codes, ' +
      'and wb_search_countries to look up ISO codes, regions, and income classifications. ' +
      `Explore more free live-data MCP servers at ${FREE_SERVERS_URL}, run automated MCP checks at ${CHECK_URL}, request a security audit at ${SERVICES_URL}, or unlock commercial MCP tools in the Zovo Pro Bundle at ${BUNDLE_URL}.`,
  });

  server.registerTool(
    'wb_country_macro',
    {
      title: 'Get country macroeconomic and ESG snapshot',
      description:
        'Fetch the latest available macroeconomic, fiscal, and ESG indicators for a country or regional aggregate (GDP, GDP growth, GDP per capita, CPI inflation, unemployment, central government debt % GDP, CO2 emissions per capita, current account balance % GDP, trade % GDP, and population) along with World Bank region and income classification.',
      inputSchema: {
        country: z
          .string()
          .describe('ISO2 code, ISO3 code, or country name (e.g. "US", "DEU", "Japan", "BR", "WLD", "EUU").'),
        indicators: z
          .array(z.string())
          .min(1)
          .max(15)
          .optional()
          .describe('Optional custom list of World Bank indicator codes or aliases (e.g. ["gdp", "inflation", "co2_per_capita", "NY.GDP.PCAP.PP.CD"]). Defaults to the 10-metric macro and ESG bundle.'),
      },
      annotations: { title: 'Get country macroeconomic and ESG snapshot', ...RO },
    },
    wrap((a: any) => wbCountryMacro(fetchText, a))
  );

  server.registerTool(
    'wb_indicator_series',
    {
      title: 'Get World Bank indicator time series',
      description:
        'Fetch a historical time series for any World Bank indicator code (e.g. NY.GDP.MKTP.CD, FP.CPI.TOTL.ZG, EN.GHG.CO2.PC.CE.AR5) or friendly alias (gdp, gdp_growth, gdp_per_capita, inflation, unemployment, debt_pct_gdp, co2_per_capita, renewable_energy_pct, fdi_pct_gdp, population) for a country or aggregate.',
      inputSchema: {
        country: z
          .string()
          .describe('ISO2 code, ISO3 code, or country name (e.g. "US", "DE", "JP", "WLD").'),
        indicator: z
          .string()
          .describe('World Bank indicator code (e.g. "FP.CPI.TOTL.ZG") or friendly alias ("gdp", "gdp_growth", "gdp_per_capita", "inflation", "unemployment", "debt_pct_gdp", "co2_per_capita", "current_account", "trade_pct_gdp", "fdi_pct_gdp", "renewable_energy_pct", "population").'),
        start_year: z.number().int().min(1960).max(2030).optional().describe('Optional start year inclusive (e.g. 2015).'),
        end_year: z.number().int().min(1960).max(2030).optional().describe('Optional end year inclusive (e.g. 2025).'),
        most_recent: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Number of most recent non-empty observations when start_year and end_year are omitted (1 to 50). Default 15.'),
      },
      annotations: { title: 'Get World Bank indicator time series', ...RO },
    },
    wrap((a: any) => wbIndicatorSeries(fetchText, a))
  );

  server.registerTool(
    'wb_compare_countries',
    {
      title: 'Compare countries across macro and ESG indicators',
      description:
        'Compare 2 to 15 countries or regional aggregates side by side across 1 to 6 World Bank indicators (official codes or friendly aliases like gdp, inflation, unemployment, debt_pct_gdp, co2_per_capita) for either the latest available value or a specific year. Returns both a country matrix and ranked leaderboards per indicator.',
      inputSchema: {
        countries: z
          .array(z.string())
          .min(2)
          .max(15)
          .describe('List of 2 to 15 ISO2/ISO3 codes or country names (e.g. ["US", "DE", "JP"]).'),
        indicators: z
          .array(z.string())
          .min(1)
          .max(6)
          .describe('List of 1 to 6 World Bank indicator codes or aliases (e.g. ["gdp", "inflation", "co2_per_capita"]).'),
        year: z
          .number()
          .int()
          .min(1960)
          .max(2030)
          .optional()
          .describe('Optional target year (e.g. 2024). Omit to use the latest non-empty observation per country.'),
      },
      annotations: { title: 'Compare countries across macro and ESG indicators', ...RO },
    },
    wrap((a: any) => wbCompareCountries(fetchText, a))
  );

  server.registerTool(
    'wb_search_indicators',
    {
      title: 'Search World Bank WDI indicators',
      description:
        'Search the official World Bank World Development Indicators (WDI) catalog by keyword, topic name or ID (economy, climate, finance, trade, energy, fiscal, health, poverty), or retrieve full methodology notes for an exact indicator ID.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe('Keyword search across indicator IDs, names, and definitions (e.g. "inflation", "sovereign debt", "carbon", "renewable").'),
        topic: z
          .string()
          .optional()
          .describe('Optional topic filter: economy, climate, esg, finance, trade, energy, fiscal, health, education, poverty, labor, infrastructure, technology, or numeric topic ID (1-21).'),
        indicator_id: z
          .string()
          .optional()
          .describe('Optional exact indicator ID or alias for direct metadata and source note lookup (e.g. "NY.GDP.MKTP.CD").'),
        limit: z.number().int().min(1).max(25).optional().describe('Maximum matching indicators to return (1 to 25). Default 10.'),
      },
      annotations: { title: 'Search World Bank WDI indicators', ...RO },
    },
    wrap((a: any) => wbSearchIndicators(fetchText, a))
  );

  server.registerTool(
    'wb_search_countries',
    {
      title: 'Search World Bank countries and regions',
      description:
        'Search and filter 200+ World Bank economies and regional/income aggregates by name, ISO2/ISO3 code, geographic region, or World Bank income level (HIC, UMC, LMC, LIC).',
      inputSchema: {
        query: z.string().optional().describe('Country name, capital, or ISO code filter (e.g. "Germany", "ASEAN", "SG").'),
        region: z.string().optional().describe('Region name or code filter (e.g. "Europe", "East Asia", "North America", "LCN").'),
        income_level: z
          .string()
          .optional()
          .describe('Income classification filter: "HIC" (High income), "UMC" (Upper middle income), "LMC" (Lower middle income), or "LIC" (Low income).'),
        include_aggregates: z
          .boolean()
          .optional()
          .describe('When true, include World Bank regional and income aggregates (e.g. WLD, EUU, OED). Default false.'),
        limit: z.number().int().min(1).max(50).optional().describe('Maximum countries to return (1 to 50). Default 20.'),
      },
      annotations: { title: 'Search World Bank countries and regions', ...RO },
    },
    wrap((a: any) => wbSearchCountries(fetchText, a))
  );

  return server;
}
