# Testing

## Code checks

CI runs `.github/workflows/ci.yml` on every push and pull request:

- Go: `gofmt`, `go vet`, `staticcheck`, `go test ./...`;
- Python: `ruff` (syntax/import/undefined-name checks), `compileall` and
  `unittest` for `scripts/` and `tests/`;
- JavaScript: `node --check`, `node --test` and ESLint for `web/assets/*.js`,
  `scripts/static_demo.js` and `tests/js/*.test.mjs`;
- GitHub Actions: `actionlint` for `.github/workflows/*.yml`.

## Go test coverage

The Go suite covers data loading and normalization, calendar grouping and
pagination, search and people matching, notes and blog filtering, demo
routing and preview meta, photo/cover caching, Navidrome proxy endpoints and
the MCP client. Run it with coverage:

```bash
go test ./...
go test -coverprofile=/tmp/life-cover.out ./...
go tool cover -func=/tmp/life-cover.out
```

Database-backed `Store` methods still need PostgreSQL for an end-to-end check;
their pure helpers and schema invariants are covered by unit tests.

## Static demo and pages tests

The JavaScript suite loads `scripts/static_demo.js` in a VM sandbox and verifies
the read-only API shim against both the synthetic fixture and the bundled
Pushkin dataset:

```bash
node --test tests/js/*.test.mjs
python3 -m unittest discover -s tests -p "test_*.py" -v
```

## GitHub Pages Pushkin demo

Build the same static bundle that GitHub Pages deploys, then run Lighthouse:

```bash
python3 scripts/build_pages.py --out _site
cd _site
python3 -m http.server 8080
npx lighthouse http://127.0.0.1:8080/ --only-categories=performance,accessibility --view
```

The CI check is in `.github/workflows/lighthouse.yml`. It fails if
**Cumulative Layout Shift** is above `0.1`.

## Main app layout

The main app needs a session cookie. Use the browser DevTools Performance panel,
record one action, and check the **Experience → Layout shifts** track.

The important case is paging the year overview. The expected result is one
stable year header and one stable stats block. The date of the selected day must
not appear between year pages.

## Local measurement

Use this in the browser console on a year overview:

```js
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) {
    if (!entry.hadRecentInput) console.log(entry.value);
  }
}).observe({ type: 'layout-shift', buffered: true });
```

A good result for one year page shift is below `0.01`.
The current year-overview shift was measured at about `0.0015`.

## Local Lighthouse results

Scores from the local build (desktop preset):

| Page | Accessibility | Best practices | SEO |
|---|---:|---:|---:|
| Main | 96 | 100 | 100 |
| Books | 100 | 100 | 100 |
| Audio | 100 | 100 | 100 |
| Notes | 100 | 100 | 100 |
| Calendar | 100 | 100 | 100 |
| GitHub Pages demo | 96 | 100 | 100 |

The main page still has one touch-target warning for a dense zoom button. The Pushkin demo has one small target warning. These do not affect layout stability.
