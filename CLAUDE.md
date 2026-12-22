# CLAUDE.md — Two Clocks

A small time zone and meeting web app (Vite + TypeScript), released as open source. `README.md` and `docs/guide.md` describe what it does.

## Check your work

- Install: `npm ci`
- Tests: `npm test` (Vitest)
- Typecheck: `npm run typecheck`
- Build: `npm run build`
- City data comes from `scripts/make-city-data.mjs`; regenerate it with that script rather than editing `src/cityData.ts` by hand.

## Rules

- The approved "glass sky" look stays. Don't change colours, layout or the logo unless the owner asks for that exact change; show before and after pictures first.
- Built from public sources only. Don't copy code, data or text from other private projects. Sample data is synthetic.
- Each release adds a dated entry to `CHANGELOG.md` and bumps the version in `package.json` and the README.
- Commits are authored as `Clifford Davy <210488234+waylandglobal@users.noreply.github.com>`, with no AI co-author trailer, attribution line or model name in commits, PRs or files.
- Work on a branch and push it; the owner opens and merges pull requests.
