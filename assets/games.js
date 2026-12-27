/* games.js — who had who: finished games as line-ups (or a full grid on wide
 * screens), live scores, and what's still to come. Picks are drawn only for
 * games that are final; gameView() in league-core.js enforces that. */
(() => {
  'use strict';
  const { $, el, abbr, city, word, Word, plural, listJoin, pref } = NFL;

  /* ---------- line-ups ---------- */
  function side(g, team, cls) {
    const right = !g.tie && g.winner === team;
    const box = el('div', null, `lineup-side ${cls}${right ? ' is-right' : ''}`);
    g.picks.filter(p => p.pick === team).forEach(p => box.append(el('span', p.player, 'chip')));
    if (!box.children.length) box.append(el('span', `Nobody had ${city(team)}`, 'sr-only'));
    return box;
  }

  function summary(g) {
    const p = el('p', null, 'lineup-sum');
    if (g.tie) { p.append(el('strong', 'Tie.'), document.createTextNode(' Nobody’s pick counts.')); return p; }
    const picked = g.picks.filter(x => x.pick).length;
    const right = g.picks.filter(x => x.pick === g.winner).length;
    p.append(el('strong', !right ? 'Nobody called it' : right === g.nPlayers ? `All ${right} right` : `${right} of ${picked} right`));
    const none = g.picks.filter(x => !x.pick).map(x => x.player);
    if (none.length) p.append(document.createTextNode(`. No pick from ${listJoin(none)}`));
    return p;
  }

  function lineup(g) {
    const art = el('article', null, 'lineup');
    art.id = `game-${g.game}`;
    const h = el('h3');
    const away = el('span', city(g.away) + ' ', g.winner === g.away ? 'is-winner' : '');
    away.append(el('b', g.away_score));
    const home = el('span', null, g.winner === g.home ? 'is-winner' : '');
    home.append(el('b', g.home_score), document.createTextNode(' ' + city(g.home)));
    h.append(away, home);
    const field = el('div', null, 'lineup-field');
    if (g.revealed) field.append(side(g, g.away, 'is-away'), side(g, g.home, 'is-home'));
    else field.append(el('p', 'Final. Picks show at the next update.', 'lineup-wait'));
    art.append(h, field);
    if (g.revealed) art.append(summary(g));
    return art;
  }

  /* ---------- full grid ---------- */
  function renderGrid(d, final) {
    const head = $('games-head');
    head.replaceChildren(...['Game', 'Winner', ...d.players].map(t => { const th = el('th', t); th.scope = 'col'; return th; }));
    $('games-body').replaceChildren(...final.filter(g => g.revealed).map(g => {
      const tr = el('tr');
      const th = el('th', `${city(g.away)} ${g.away_score}, ${city(g.home)} ${g.home_score}`); th.scope = 'row';
      tr.append(th, el('td', g.tie ? 'Tie' : abbr(g.winner)));
      g.picks.forEach(p => {
        const td = el('td');
        const ok = p.pick === g.winner;
        const chip = el('span', p.pick ? abbr(p.pick) : '–', 'pick' + (!p.pick || g.tie ? '' : ok ? ' is-right' : ' is-wrong'));
        if (p.pick && !g.tie) chip.append(el('span', ok ? ' right' : ' wrong', 'sr-only'));
        td.append(chip);
        tr.append(td);
      });
      return tr;
    }));
  }

  /* ---------- layout switch ---------- */
  function setView(view, save) {
    const grid = view === 'grid';
    document.body.dataset.gamesView = grid ? 'grid' : 'cards';
    document.querySelectorAll('.switch button').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.view === (grid ? 'grid' : 'cards'))));
    if (save) pref.set('games-view', grid ? 'grid' : 'cards');
  }
  document.querySelectorAll('.switch button').forEach(b =>
    b.addEventListener('click', () => setView(b.dataset.view, true)));
  setView(pref.get('games-view') || 'cards', false);

  let hashHandled = false;
  NFL.start({
    needs: { feed: true, scores: true },
    render(d) {
      const { all, live, later, final } = NFL.groupGames(d);
      const week = d.meta.week;
      const parts = [];
      if (final.length) parts.push(`${word(final.length)} final`);
      if (live.length) parts.push(`${word(live.length)} on now`);
      if (later.length) parts.push(`${word(later.length)} to come`);
      $('games-sub').textContent = !all.length ? 'The schedule appears once the week is set.'
        : final.length === all.length ? `Week ${week} is complete. Everyone lines up behind the team they picked.`
        : `Week ${week}: ${listJoin(parts)}. Everyone lines up behind their team once a game is over.`;

      $('live-section').hidden = !live.length;
      const row = v => { const r = NFL.gameRow(v); r.id = `game-${v.game}`; return r; };
      $('live-list').replaceChildren(...live.map(row));

      $('game-cards').replaceChildren(...(final.length ? final.map(lineup)
        : [el('p', `No Week ${week} games are final yet. Line-ups appear here as they finish.`, 'empty')]));
      renderGrid(d, final);

      $('later-section').hidden = !later.length;
      const short = later.filter(v => v.nPicked < v.nPlayers);
      $('later-sub').textContent = short.length === later.length ? 'Still waiting on picks for every one of these.'
        : short.length ? `${Word(short.length)} of these ${short.length === 1 ? 'is' : 'are'} still waiting on picks.`
        : `Everyone’s picks are in for ${later.length === 1 ? 'this one' : 'all of these'}.`;
      $('later-list').replaceChildren(...later.map(row));

      // Deep link to one game, e.g. /games/#game-3
      if (!hashHandled && /^#game-\d+$/.test(location.hash)) {
        hashHandled = true;
        const t = document.querySelector(location.hash);
        if (t) t.scrollIntoView({ block: 'start' });
      }
    },
    renderError() {
      $('games-sub').textContent = 'Live data isn’t loading right now. Trying again shortly.';
      $('game-cards').replaceChildren(el('p', 'Games are unavailable for the moment.', 'empty'));
    }
  });
})();
