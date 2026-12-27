/* league-core.js — shared data layer for nfl.jerrykensinger.com
 *
 * Reads ONLY sanitized public sources:
 *   - the public "NFL League Website Feed" Google Sheet (tabs: meta,
 *     submission_status, games, weekly_records, season_standings), written
 *     every ~30 min from the private master workbook + ESPN final scores
 *   - archived history JSON on jerrykensinger.com (nfl-weekly-history.json is
 *     updated automatically by that repo's "Archive NFL weekly records"
 *     workflow; nfl-legacy-YYYY.json hold verified past seasons)
 *
 *   - ESPN's public scoreboard, for live scores, clocks and kickoff times.
 *     It is optional: if it can't be reached, pages fall back to the feed.
 *
 * Reveal rule (league rule since Dec 12, 2026): a game's picks show only
 * after the game is officially final. The feed leaves pick cells blank until
 * then, and gameView() checks again, so an unfinished game's picks are never
 * drawn even if the feed publishes them early.
 *
 * Each page loads this file plus one page module that calls
 * NFL.start({ needs, render }).
 */
(() => {
  'use strict';

  const FEED_ID = '18BN00MtCX4iSMBtkPdbS2LVBOE3BnMdppQnPQY1fUJM';
  const REFRESH_MS = 5 * 60 * 1000;
  const SCORES_MS = 60 * 1000;      // while games are on
  const REGULAR_WEEKS = 18;
  // Archived data files live on the main site (its workflow commits there).
  const SITE = 'https://jerrykensinger.com/';
  const LEGACY_YEARS = [2023, 2024, 2025];

  const ABBR = {
    'Arizona Cardinals': 'ARI', 'Atlanta Falcons': 'ATL', 'Baltimore Ravens': 'BAL',
    'Buffalo Bills': 'BUF', 'Carolina Panthers': 'CAR', 'Chicago Bears': 'CHI',
    'Cincinnati Bengals': 'CIN', 'Cleveland Browns': 'CLE', 'Dallas Cowboys': 'DAL',
    'Denver Broncos': 'DEN', 'Detroit Lions': 'DET', 'Green Bay Packers': 'GB',
    'Houston Texans': 'HOU', 'Indianapolis Colts': 'IND', 'Jacksonville Jaguars': 'JAX',
    'Kansas City Chiefs': 'KC', 'Las Vegas Raiders': 'LV', 'Los Angeles Chargers': 'LAC',
    'Los Angeles Rams': 'LAR', 'Miami Dolphins': 'MIA', 'Minnesota Vikings': 'MIN',
    'New England Patriots': 'NE', 'New Orleans Saints': 'NO', 'New York Giants': 'NYG',
    'New York Jets': 'NYJ', 'Philadelphia Eagles': 'PHI', 'Pittsburgh Steelers': 'PIT',
    'San Francisco 49ers': 'SF', 'Seattle Seahawks': 'SEA', 'Tampa Bay Buccaneers': 'TB',
    'Tennessee Titans': 'TEN', 'Washington Commanders': 'WSH', 'New Orlean Saints': 'NO'
  };
  const abbr = name => ABBR[name] || name;
  // Short display name: "Chicago Bears" -> "Chicago"; keeps two-word cities.
  const city = name => {
    const n = String(name || '');
    const parts = n.split(' ');
    if (parts.length < 2) return n;
    const twoWord = ['New', 'Los', 'Las', 'San', 'Tampa', 'Green', 'Kansas'];
    if (twoWord.includes(parts[0]) && parts.length > 2) {
      // Disambiguate shared cities by nickname.
      if (parts[0] + ' ' + parts[1] === 'New York') return 'NY ' + parts.slice(2).join(' ');
      if (parts[0] + ' ' + parts[1] === 'Los Angeles') return 'LA ' + parts.slice(2).join(' ');
      return parts.slice(0, 2).join(' ');
    }
    return parts.slice(0, -1).join(' ');
  };

  const $ = id => document.getElementById(id);

  function el(tag, text, cls) {
    const e = document.createElement(tag);
    if (text !== undefined && text !== null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }

  // Small numbers read as words in headlines and sentences.
  const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const word = n => WORDS[n] || String(n);
  const Word = n => { const w = word(n); return w.charAt(0).toUpperCase() + w.slice(1); };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
  const listJoin = items => items.length < 2 ? items.join('')
    : items.length === 2 ? `${items[0]} and ${items[1]}`
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

  function timeout(ms) {
    return typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined;
  }

  async function gviz(sheet) {
    const url = `https://docs.google.com/spreadsheets/d/${FEED_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(sheet)}`;
    const res = await fetch(url, { cache: 'no-store', signal: timeout(15000) });
    if (!res.ok) throw new Error('feed ' + res.status);
    const text = await res.text();
    const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if (data.status !== 'ok') throw new Error('feed status ' + data.status);
    const labels = data.table.cols.map(c => c.label);
    const rows = (data.table.rows || []).map(r => (r.c || []).map(cell => (cell && cell.v !== null && cell.v !== undefined) ? cell.v : ''));
    return { labels, rows };
  }

  function asObjects(parsed) {
    return parsed.rows.map(r => {
      const o = {};
      parsed.labels.forEach((l, i) => { o[l] = r[i]; });
      return o;
    });
  }

  async function weeklyHistory() {
    const res = await fetch(SITE + 'nfl-weekly-history.json?ts=' + Date.now(), {
      cache: 'no-store', signal: timeout(15000)
    });
    if (!res.ok) throw new Error('weekly history ' + res.status);
    return res.json();
  }

  // 2023–25 seasons were reconstructed from their archived Google Sheets.
  let legacyPromise = null;
  function loadLegacyHistory() {
    if (!legacyPromise) {
      legacyPromise = Promise.all(LEGACY_YEARS.map(async year => {
        const response = await fetch(SITE + 'nfl-legacy-' + year + '.json', { cache: 'no-store' });
        if (!response.ok) throw new Error('Historical season ' + year + ': ' + response.status);
        return response.json();
      })).catch(err => { legacyPromise = null; throw err; });
    }
    return legacyPromise;
  }

  function fmtKickoff(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
  }
  function fmtKickoffLong(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
  }
  const ET = { timeZone: 'America/New_York' };
  const fmtClock = d => d.toLocaleTimeString('en-US', { ...ET, hour: 'numeric', minute: '2-digit' });
  function kickoffDay(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d)) return '';
    const day = x => x.toLocaleDateString('en-US', ET);
    return day(d) === day(new Date()) ? 'Today' : d.toLocaleDateString('en-US', { ...ET, weekday: 'short' });
  }
  // "2026-10-24 10:43 AM ET" -> "10:43 AM ET" (date kept when not today).
  function fmtUpdated(generatedEt, generatedUtc) {
    const d = new Date(generatedUtc);
    if (!isNaN(d)) {
      const opts = { timeZone: 'America/New_York' };
      const sameDay = d.toLocaleDateString('en-US', opts) === new Date().toLocaleDateString('en-US', opts);
      return d.toLocaleString('en-US', { ...opts, ...(sameDay ? {} : { weekday: 'short' }), hour: 'numeric', minute: '2-digit' }) + ' ET';
    }
    return generatedEt || '';
  }

  // The feed writer has mistakenly included dashboard Sorted Results rows as
  // games. Only an actual NFL-vs-NFL matchup may affect live game totals.
  function normalizeFeed(meta, submission, parsedGames) {
    const all = asObjects(parsedGames);
    const isGame = g => Object.hasOwn(ABBR, String(g.away).trim()) &&
      Object.hasOwn(ABBR, String(g.home).trim()) &&
      String(g.away).trim() !== String(g.home).trim() &&
      Number.isInteger(+g.game) && +g.game >= 1 && +g.game <= 16;
    const real = all.filter(isGame);
    const extra = all.filter(g => !isGame(g));
    const total = real.length;

    // Known feed bug: each standings row leaks false picks into the first
    // dashboard player columns. n_picked says how many leaked. Apply only
    // when the exact known standings-row shape is present.
    const standingsLeak = extra.length > 0 && extra.every(g =>
      submission.some(p => p.player === String(g.away)) &&
      /^\d+$/.test(String(g.home)) && !g.kickoff_et &&
      g.state === 'scheduled' && [0, 1, 2].includes(+g.n_picked));
    const corrected = submission.map((p, idx) => {
      const extraPicks = standingsLeak ? extra.filter(g => +g.n_picked > idx).length : 0;
      const picks = Math.max(0, Math.min(total, (+p.picks_in || 0) - extraPicks));
      return { ...p, picks_in: picks, games_total: total,
        status: picks === total && total > 0 ? 'COMPLETE' :
          picks === 0 ? 'NOT STARTED' : `${total - picks} REMAINING` };
    });
    const parsed = { ...parsedGames, rows: parsedGames.rows.filter((r, i) => isGame(all[i])) };
    const players = parsed.labels.filter(l => l.endsWith('_pick')).map(l => l.slice(0, -5));
    return {
      meta: { ...meta, games_total: total,
        games_final: real.filter(g => g.state === 'final').length },
      submission: corrected,
      games: parsed,
      gameRows: asObjects(parsed),
      players
    };
  }

  /* ---------- live scores (ESPN public scoreboard) ---------- */
  const gameKey = (away, home) => `${abbr(String(away).trim())}@${abbr(String(home).trim())}`;

  // League weeks 1-18 are the regular season; 19-22 are the playoff rounds
  // (ESPN's postseason week 4 is the Pro Bowl, so the Super Bowl is week 5).
  function scoreboardUrl(week) {
    const w = +week;
    const q = w <= REGULAR_WEEKS ? `seasontype=2&week=${w}` : `seasontype=3&week=${{ 19: 1, 20: 2, 21: 3, 22: 5 }[w] || 1}`;
    return `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?${q}`;
  }

  async function liveScores(week) {
    const res = await fetch(scoreboardUrl(week), { cache: 'no-store', signal: timeout(10000) });
    if (!res.ok) throw new Error('scores ' + res.status);
    const data = await res.json();
    const games = {};
    (data.events || []).forEach(e => {
      const teams = ((e.competitions || [])[0] || {}).competitors || [];
      const side = s => teams.find(t => t.homeAway === s);
      const away = side('away'), home = side('home');
      const type = (e.status && e.status.type) || {};
      if (!away || !home) return;
      const clock = /^(\d+:\d+) - (.+)$/.exec(type.shortDetail || '');
      games[gameKey(away.team.displayName, home.team.displayName)] = {
        kickoff: e.date,
        state: type.state,                    // pre | in | post
        completed: type.completed === true,
        off: /POSTPONED|CANCELED|SUSPENDED/.test(type.name || '') ? (type.description || 'Postponed') : '',
        detail: clock ? `${clock[2]} ${clock[1]}` : (type.shortDetail || ''),
        away_score: String(away.score ?? ''), home_score: String(home.score ?? '')
      };
    });
    return games;
  }

  /* ---------- one game, feed and live scores combined ---------- */
  function gameView(g, players, live) {
    const e = (live || {})[gameKey(g.away, g.home)];
    const feedFinal = g.state === 'final';
    const final = feedFinal || Boolean(e && e.completed);
    const isLive = !final && (e ? e.state === 'in' : g.state === 'in_progress');
    const useEspn = e && !feedFinal && e.state !== 'pre';
    const away_score = useEspn ? e.away_score : g.away_score;
    const home_score = useEspn ? e.home_score : g.home_score;
    const hasScores = away_score !== '' && home_score !== '';
    const level = hasScores && +away_score === +home_score;
    const tie = final && (String(g.winner).toUpperCase() === 'TIE' || (!g.winner && level));
    let winner = tie ? '' : g.winner;
    if (final && !tie && !winner && hasScores) winner = +away_score > +home_score ? g.away : g.home;
    const picks = players.map(p => ({
      player: p,
      pick: final ? String(g[`${p}_pick`] || '').trim() : '',
      result: final ? String(g[`${p}_result`] || '').trim().toLowerCase() : ''
    }));
    const revealed = final && picks.some(p => p.pick);
    return { ...g, away_score, home_score, winner, final, live: isLive, tie, picks, revealed,
      kickoff_et: g.kickoff_et || (e && e.kickoff) || '',
      clock: isLive ? ((e && e.detail) || 'Live') : '',
      off: !final && !isLive && e ? e.off : '',
      nPicked: +g.n_picked || 0, nPlayers: players.length };
  }

  const kick = v => { const t = Date.parse(v.kickoff_et); return isNaN(t) ? Infinity : t; };
  function groupGames(d) {
    const views = d.gameRows.map(g => gameView(g, d.players, d.live));
    const byKick = (a, b) => (kick(a) === kick(b) ? 0 : kick(a) - kick(b)) || +a.game - +b.game;
    return {
      all: views,
      live: views.filter(v => v.live).sort(byKick),
      later: views.filter(v => !v.live && !v.final).sort(byKick),
      final: views.filter(v => v.final).sort((a, b) => byKick(b, a))   // newest first
    };
  }

  // One line of the "On now" and "Still to come" lists.
  function gameRow(v, href) {
    const row = el(href ? 'a' : 'div', null, 'score-row');
    if (href) row.href = href;
    const lead = v.live ? +v.away_score - +v.home_score : 0;
    row.append(el('span', city(v.away), 'score-team' + (lead > 0 ? ' is-ahead' : '')));
    const mid = el('span', null, 'score-mid');
    if (v.live) mid.append(el('b', `${v.away_score}–${v.home_score}`), el('small', v.clock));
    else if (v.off) mid.append(el('b', '–'), el('small', v.off));
    else if (v.kickoff_et) mid.append(el('b', fmtClock(new Date(v.kickoff_et))), el('small', kickoffDay(v.kickoff_et)));
    else mid.append(el('b', '–'), el('small', 'Time not set'));
    if (!v.live && v.nPicked < v.nPlayers) mid.append(el('small', `${v.nPicked} of ${v.nPlayers} picked`, 'score-need'));
    row.append(mid, el('span', city(v.home), 'score-team is-home' + (lead < 0 ? ' is-ahead' : '')));
    return row;
  }

  // Who leads the season, and who is next. Ties are found by record.
  function seasonRace(rows) {
    const sorted = [...rows].sort((a, b) => (+b.correct || 0) - (+a.correct || 0) ||
      (+a.wrong || 0) - (+b.wrong || 0) || (+a.rank || 99) - (+b.rank || 99));
    if (!sorted.length || !(+sorted[0].correct > 0)) return { sorted, tops: [], next: [], gap: 0, lead: 0 };
    const lead = +sorted[0].correct;
    const tops = sorted.filter(p => +p.correct === lead && +p.wrong === +sorted[0].wrong);
    const chase = sorted.slice(tops.length);
    const next = chase.filter(p => +p.correct === +chase[0].correct);
    return { sorted, tops, next, lead, gap: chase.length ? lead - +chase[0].correct : 0 };
  }

  /* ---------- page lifecycle ---------- */
  const state = { last: null, refreshing: false, live: {}, liveAt: 0, liveSig: '{}' };

  function setUpdated(text) { const u = $('league-updated'); if (u) u.textContent = text; }

  function renderShared(data) {
    const meta = data.meta;
    if (!meta) return;
    document.querySelectorAll('[data-week]').forEach(n => { n.textContent = `Week ${meta.week}`; });
    renderUpdated(meta);
  }
  // Two sources, two times: the feed can be older than the live scores.
  function renderUpdated(meta) {
    const feed = `Picks and standings updated ${fmtUpdated(meta.generated_et, meta.generated_utc)}`;
    setUpdated(state.liveAt ? `${feed}. Scores from ESPN, ${fmtClock(new Date(state.liveAt))} ET.` : `${feed}.`);
  }

  async function loadScores(week) {
    const live = await liveScores(week);
    state.live = live;
    state.liveAt = Date.now();
    const sig = JSON.stringify(live);
    const changed = sig !== state.liveSig;
    state.liveSig = sig;
    return changed;
  }

  async function load(needs) {
    const jobs = {};
    if (needs.feed) {
      jobs.meta = gviz('meta');
      jobs.submission = gviz('submission_status');
      jobs.games = gviz('games');
      jobs.weekly = gviz('weekly_records');
      jobs.season = gviz('season_standings');
    }
    if (needs.history) jobs.history = weeklyHistory().catch(() => null);
    if (needs.legacy) jobs.legacy = loadLegacyHistory().catch(() => []);
    const keys = Object.keys(jobs);
    const values = await Promise.all(keys.map(k => jobs[k]));
    const raw = Object.fromEntries(keys.map((k, i) => [k, values[i]]));
    const data = { history: raw.history || null, legacy: raw.legacy || [], live: {} };
    if (needs.feed) {
      const sourceMeta = asObjects(raw.meta)[0] || {};
      if (!(+sourceMeta.week > 0) || !sourceMeta.generated_utc) throw new Error('Missing feed metadata');
      const clean = normalizeFeed(sourceMeta, asObjects(raw.submission), raw.games);
      Object.assign(data, clean, {
        weekly: asObjects(raw.weekly),
        season: asObjects(raw.season)
      });
      if (needs.scores) {
        await loadScores(clean.meta.week).catch(() => { state.liveAt = 0; });
        data.live = state.live;
      }
    }
    return data;
  }

  function start({ needs = { feed: true }, render, renderError }) {
    async function refresh() {
      if (state.refreshing) return;
      state.refreshing = true;
      try {
        const data = await load(needs);
        if (needs.feed) renderShared(data);
        render(data);
        state.last = data;
        state.lastAt = Date.now();
        document.documentElement.classList.add('league-loaded');
      } catch (err) {
        const m = state.last && state.last.meta;
        if (needs.feed) setUpdated(state.last
          ? `Couldn’t refresh. Showing data from ${m ? fmtUpdated(m.generated_et, m.generated_utc) : 'earlier'}; trying again shortly.`
          : 'Live data isn’t loading. Trying again shortly, or reload the page.');
        if (!state.last && renderError) renderError(err);
      } finally {
        state.refreshing = false;
      }
    }
    // Between feed refreshes, keep scores moving while games are on.
    async function refreshScores() {
      const d = state.last;
      if (!d || state.refreshing || document.visibilityState !== 'visible') return;
      const now = Date.now();
      const active = groupGames(d);
      if (!active.live.length && !active.later.some(v => kick(v) - now < 2 * SCORES_MS)) return;
      try {
        const changed = await loadScores(d.meta.week);
        d.live = state.live;
        if (changed && !state.refreshing) render(d);
        renderUpdated(d.meta);
      } catch (e) { /* the next feed refresh tries again */ }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh);
    else refresh();
    setInterval(refresh, REFRESH_MS);
    if (needs.scores) setInterval(refreshScores, SCORES_MS);
    // Catch up promptly when a phone brings the tab back to the foreground.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.last && Date.now() - (state.lastAt || 0) > 60000) refresh();
    });
  }

  // Small, failure-tolerant per-viewer preferences.
  const pref = {
    get(key) { try { return localStorage.getItem('nfl-' + key); } catch (e) { return null; } },
    set(key, v) { try { localStorage.setItem('nfl-' + key, v); } catch (e) { /* ignore */ } }
  };

  // Rank with ties: equal records share a rank (existing league behaviour).
  function rankRows(rows, keyFn) {
    let rank = 0, prev = null;
    return rows.map((r, i) => {
      const k = keyFn(r);
      if (k !== prev) rank = i + 1;
      prev = k;
      return { ...r, _rank: rank };
    });
  }

  function messageRow(body, text, span) {
    const tr = el('tr'), td = el('td', text);
    td.colSpan = span; tr.append(td); body.replaceChildren(tr);
  }

  /* ---------- light / dark button ---------- */
  (() => {
    const root = document.documentElement, button = document.querySelector('.theme-toggle');
    if (!button) return;
    const label = () => {
      const text = root.dataset.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
      button.setAttribute('aria-label', text);
      button.title = text;
    };
    label();
    button.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('jk-theme', root.dataset.theme); } catch (e) { /* ignore */ }
      label();
    });
  })();

  window.NFL = {
    FEED_ID, SITE, ABBR, REGULAR_WEEKS, abbr, city, $, el, word, Word, plural, listJoin, gviz, asObjects,
    normalizeFeed, gameView, groupGames, gameRow, seasonRace, weeklyHistory, loadLegacyHistory, fmtKickoff,
    fmtKickoffLong, fmtUpdated, start, pref, rankRows, messageRow
  };
})();
