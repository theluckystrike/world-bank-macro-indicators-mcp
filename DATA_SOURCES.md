# Data sources

This MCP server reads live public macroeconomic, fiscal, development, and ESG statistics from the official World Bank v2 JSON API. No API key is required.

## Upstream endpoints

- Country macroeconomic and ESG snapshots from `https://api.worldbank.org/v2/country/{code}/indicator/{indicators}?format=json&source=2&mrnev=1`
- Historical indicator time series from `https://api.worldbank.org/v2/country/{code}/indicator/{indicator}?format=json`
- Multi-country comparisons from `https://api.worldbank.org/v2/country/{codes}/indicator/{indicators}?format=json`
- World Development Indicators catalog and metadata from `https://api.worldbank.org/v2/source/2/indicator?format=json&per_page=2000` and `https://api.worldbank.org/v2/indicator/{id}?format=json`
- Countries, regions, and income levels from `https://api.worldbank.org/v2/country?format=json&per_page=400`

## Caching and access policy

All upstream requests include `User-Agent: McpStamp-WorldBank/1.0 (support@zovo.one)`. Only HTTP 2xx upstream responses are cached at the Cloudflare edge.
