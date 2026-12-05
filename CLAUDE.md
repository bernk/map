# Notes for Claude

- Goals, quality bar and roadmap: `docs/PLAN.md`. Check work against its goals (smooth UX, reliability, offline,
  no login, batch-friendly data management).
- Build, test and type-check before committing: `npm run build` (includes `tsc -b`), `npm test`, and `npm run e2e`
  (Playwright, against the e2e build, which adds `window.waymark` test hooks). CI (`.github/workflows/ci.yml`) runs
  these plus `npm run e2e:perf` on every push. Never commit the owner's own GPX files: the repo is public.
- **After every commit pushed to `main`, deploy the site: `npm run deploy`.** It builds the current commit and
  publishes it to the `gh-pages` branch, which GitHub Pages serves at the custom domain in that branch's `CNAME`
  (the script keeps that file). The owner asked for this until a GitHub Actions workflow replaces it.
- The service worker (offline support) exists only in production builds: check offline behavior with `npm run build`
  and `npm run preview`, not the dev server.
- "Paths" means tracks and routes together.
