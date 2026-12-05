# Notes for Claude

- Build, test and type-check before committing: `npm run build` (includes `tsc -b`) and `npm test`.
- **After every commit pushed to `main`, deploy the site: `npm run deploy`.** It builds the current commit and
  publishes it to the `gh-pages` branch, which GitHub Pages serves at the custom domain in that branch's `CNAME`
  (the script keeps that file). The owner asked for this until a GitHub Actions workflow replaces it.
- "Paths" means tracks and routes together.
