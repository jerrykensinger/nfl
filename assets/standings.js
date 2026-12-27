/* standings.js — season and this-week tables, plus every completed week */
(() => {
  'use strict';
  const { $, el, word, plural, listJoin, rankRows, messageRow } = NFL;

  /* ---------- tabs ---------- */
  const tabs = [...document.querySelectorAll('.switch [role="tab"]')];
  function select(name, focus) {
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
      if (on && focus) t.focus();
    });
    const hash = name === 'week' ? '#week' : '';
    if (location.hash !== hash) history.replaceState(null, '', location.pathname + hash);
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t.dataset.tab));
    t.addEventListener('keydown', e => {
      const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        select(tabs[e.key === 'Home' ? 0 : tabs.length - 1].dataset.tab, true);
      } else if (dir) {
        e.preventDefault();
        select(tabs[(i + dir + tabs.length) % tabs.length].dataset.tab, true);
      }
    });
  });
  select(location.hash === '#week' ? 'week' : 'season');
  window.addEventListener('hashchange', () => select(location.hash === '#week' ? 'week' : 'season'));

  function row(p, rank, lead, cells) {
    const tr = el('tr', null, lead ? 'is-lead' : '');
    tr.append(el('td', rank, 'rank'));
    const th = el('th'); th.scope = 'row'; th.append(el('span', p.player, 'tag')); tr.append(th);
    cells.forEach(([value, cls]) => tr.append(el('td', value, cls)));
    return tr;
  }

  /* ---------- season ---------- */
  function renderSeason(rows) {
    const body = $('season-body'), sub = $('standings-sub');
    const { sorted, tops, next, lead, gap } = NFL.seasonRace(rows);
    if (!sorted.length) {
      sub.textContent = 'The table fills in after the first final game.';
      return messageRow(body, 'No results yet.', 7);
    }
    if (tops.length) {
      const names = tops.map(p => p.player), chase = next.map(p => p.player);
      sub.textContent = (names.length > 3 ? `${names.length} players lead` : `${listJoin(names)} ${names.length > 1 ? 'lead' : 'leads'}`) +
        ` with ${lead} right.` + (chase.length && chase.length < 4 && gap
        ? ` ${listJoin(chase)} ${chase.length > 1 ? 'are' : 'is'} ${word(gap)} back.` : '');
    }
    // Equal records share a rank.
    body.replaceChildren(...rankRows(sorted, p => `${p.correct}-${p.wrong}`).map(p => {
      const back = lead - (+p.correct || 0);
      return row(p, p._rank, p._rank === 1 && lead > 0, [[p.correct], [p.wrong], [back ? String(back) : '–'],
        [`${p.win_pct}%`, 'wide'], [p.weekly_wins]]);
    }));
  }

  /* ---------- this week ---------- */
  function renderWeek(rows, meta) {
    const body = $('weekly-body'), sub = $('weekly-sub'), banner = $('weekly-winner');
    const total = +meta.games_total || 0, fin = +meta.games_final || 0, scored = +meta.games_scored || 0;
    banner.hidden = true;
    if (!scored) {
      messageRow(body, `No Week ${meta.week} games are final yet.`, 6);
      sub.textContent = '';
      return;
    }
    const sorted = rankRows([...rows].sort((a, b) =>
      (+b.correct || 0) - (+a.correct || 0) || (+a.wrong || 0) - (+b.wrong || 0)),
      p => `${p.correct}-${p.wrong}`);
    body.replaceChildren(...sorted.map(p => row(p, p._rank, p._rank === 1, [[p.correct], [p.wrong], [p.no_pick],
      [(+p.scored || 0) ? `${p.win_pct}%` : '–', 'wide']])));
    const done = total && fin === total;
    sub.textContent = done ? `Week ${meta.week} is final. All ${total} games are counted.`
      : `Week ${meta.week}, counting ${scored} of ${plural(total, 'game')}. Equal records are tied.`;
    if (done) {
      const top = +sorted[0].correct || 0;
      const winners = sorted.filter(p => (+p.correct || 0) === top).map(p => p.player);
      banner.hidden = false;
      banner.replaceChildren(el('strong', `${listJoin(winners)} ${winners.length > 1 ? 'share' : 'wins'} Week ${meta.week}`),
        document.createTextNode(` at ${top}–${sorted[0].wrong}.`));
    }
  }

  /* ---------- completed weeks (from the archive) ---------- */
  function renderCompleted(history, seasonRows) {
    const head = $('weeks-head'), body = $('weeks-body'), sub = $('weeks-sub');
    const weeks = history && Array.isArray(history.weeks)
      ? history.weeks.slice().sort((a, b) => (+b.week || 0) - (+a.week || 0)) : [];   // newest first
    if (!weeks.length) {
      sub.textContent = history ? 'Completed weeks appear here.' : 'Completed weeks aren’t loading right now.';
      messageRow(body, history ? 'No completed weeks yet.' : 'Unavailable right now.', 1);
      return;
    }
    const ties = weeks.some(w => Object.values(w.records || {}).some(r => +r.push));
    sub.textContent = `Right–wrong, newest week first. Yellow marks each week’s best.${ties ? ' T means a game ended in a tie.' : ''}`;

    head.replaceChildren(el('th', 'Player'), ...weeks.map(w => el('th', `Wk ${w.week}`)));
    [...head.children].forEach(th => { th.scope = 'col'; });
    head.closest('table').classList.add('sticky-first');

    const order = new Map(NFL.seasonRace(seasonRows || []).sorted.map((r, i) => [String(r.player || ''), i]));
    const at = p => order.has(p) ? order.get(p) : 99;
    const players = [...new Set(weeks.flatMap(w => Object.keys(w.records || {})))]
      .sort((a, b) => at(a) - at(b) || a.localeCompare(b));
    // Shared wins count for everyone who tied.
    const best = weeks.map(w => Math.max(0, ...Object.values(w.records || {}).map(r => +r.correct || 0)));

    body.replaceChildren(...players.map(player => {
      const tr = el('tr');
      const th = el('th', player); th.scope = 'row'; tr.append(th);
      weeks.forEach((w, i) => {
        const rec = (w.records || {})[player];
        const top = rec && (+rec.correct || 0) === best[i];
        const td = el('td', null, top ? 'is-best' : '');
        td.append(el('span', rec ? `${+rec.correct || 0}–${+rec.wrong || 0}${+rec.push ? ` ${+rec.push}T` : ''}` : '–'));
        if (top) td.append(el('span', ' best', 'sr-only'));
        tr.append(td);
      });
      return tr;
    }));
  }

  NFL.start({
    needs: { feed: true, history: true },
    render(d) {
      renderSeason(d.season);
      renderWeek(d.weekly, d.meta);
      renderCompleted(d.history, d.season);
    },
    renderError() {
      $('standings-sub').textContent = 'Live data isn’t loading right now. Trying again shortly.';
      messageRow($('season-body'), 'Unavailable right now.', 7);
      messageRow($('weekly-body'), 'Unavailable right now.', 6);
      messageRow($('weeks-body'), 'Unavailable right now.', 1);
    }
  });
})();
