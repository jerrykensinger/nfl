# nfl.jerrykensinger.com

NFL Picks League site, served by GitHub Pages from this repo (`CNAME` → nfl.jerrykensinger.com).

## Pages
| URL | File | Script |
| --- | --- | --- |
| `/` Home: season race on the field, this week pick by pick, live and upcoming games, who still has picks to make | `index.html` | `assets/home.js` |
| `/games/` Who had who: finished games as line-ups (or a full grid on wide screens), live scores, upcoming games | `games/index.html` | `assets/games.js` |
| `/standings/` Season and This week tables, plus every completed week | `standings/index.html` | `assets/standings.js` |
| `/history/` Record book with season selector | `history/index.html` | `assets/history.js` |
| any other path | `404.html` | none |

Every page loads `assets/league-core.js` (data loading, live scores, the reveal check, theme button, helpers) and `assets/league.css` ("The field" design). The site no longer uses `style.css` or `script.js` from jerrykensinger.com. Archivo is served from `assets/fonts/` (SIL Open Font License). The header is the same block in all five HTML files; change it in all five. Bump the `?v=` query on asset links when changing CSS or JS.

## Data (read-only, public sources)
- Google Sheet **NFL League Website Feed** (`18BN00MtCX4iSMBtkPdbS2LVBOE3BnMdppQnPQY1fUJM`), tabs `meta`, `submission_status`, `games`, `weekly_records`, `season_standings`. An updater writes it from the private master workbook; this site never writes anywhere.
- ESPN's public scoreboard (`site.api.espn.com`), read by the visitor's browser: live scores, clocks and kickoff times. Optional. If it can't be reached the pages use the feed alone. Picks and standings never come from ESPN.
- `https://jerrykensinger.com/nfl-weekly-history.json`: completed weeks, appended by the **Archive NFL weekly records** workflow in `jerrykensinger/jerrykensinger.github.io`.
- `https://jerrykensinger.com/nfl-legacy-2023.json` to `-2025.json`: verified past seasons.

## Rules the pages rely on
- A game's picks show only after it is officially final (league rule since Dec 12, 2026). The feed leaves them blank until then, and `gameView()` in `league-core.js` checks again, so an unfinished game's picks are never drawn even if the feed has them.
- NFL ties are a push (neither right nor wrong) but count as final games.
- The feed is reloaded every 5 minutes, and scores every minute while games are on. Both catch up when a phone brings the tab back.
