/* home.js — the season race and this week at a glance (nfl.jerrykensinger.com/) */
(() => {
  'use strict';
  const { $, el, abbr, city, word, Word, plural, listJoin, messageRow } = NFL;

  // Links from the old single-page layout (/#season etc.) go to their new home.
  const moved = { '#games': '/games/', '#season': '/standings/', '#weekly': '/standings/#week', '#history': '/history/' };
  if (moved[location.hash]) location.replace(moved[location.hash]);

  const nick = name => String(name).split(' ').pop();   // "Washington Commanders" -> "Commanders"

  /* ---------- headline ---------- */
  function renderHeadline(d, race) {
    const { tops, next, gap, lead } = race;
    const title = $('race-title'), sub = $('race-sub');
    if (!tops.length) {
      title.textContent = 'The season race';
      sub.textContent = 'It starts when the first game goes final.';
      return;
    }
    const names = tops.map(p => p.player);
    title.textContent = names.length === 1 ? (gap ? `${names[0]} leads by ${gap}` : `${names[0]} leads the league`)
      : names.length === 2 ? `${names[0]} and ${names[1]} are level at ${lead}`
      : `${Word(names.length)} players are level at ${lead}`;

    const week = +d.meta.week;
    const games = Math.max(0, (+d.meta.games_total || 0) - (+d.meta.games_final || 0));
    const weeks = Math.max(0, NFL.REGULAR_WEEKS - week);
    const left = [];
    if (games) left.push(`${plural(games, `Week ${week} game`)}`);
    if (weeks) left.push(games ? `${word(weeks)} full ${weeks === 1 ? 'week' : 'weeks'}` : `${word(weeks)} ${weeks === 1 ? 'week' : 'weeks'}`);
    const toGo = left.length ? `, with ${left.join(' and ')} to go` : '';
    const chasers = next.map(p => p.player);
    const chase = !chasers.length ? '' : chasers.length > 3 ? `${Word(chasers.length)} players are`
      : `${listJoin(chasers)} ${chasers.length > 1 ? 'are' : 'is'}`;
    sub.textContent = `Season race by correct picks. ` +
      (chase ? `${chase} ${gap ? word(gap) : 'right'} ${gap ? 'back' : 'behind'}${toGo}.` : '');
  }

  /* ---------- the field ---------- */
  let ran = false;
  function renderField(race) {
    const rows = race.sorted;
    const lanes = $('lanes'), yards = $('field-yards');
    lanes.closest('.field').classList.toggle('is-empty', !rows.length);
    if (!rows.length) {
      lanes.replaceChildren(el('li', 'Standings appear after the first final game.', 'lanes-wait'));
      yards.replaceChildren();
      return;
    }
    const scores = rows.map(p => +p.correct || 0);
    const min = Math.min(...scores), max = Math.max(...scores);
    const pad = Math.max(1, (max - min) * 0.08);
    // Smallest yard-line spacing that keeps the field to nine cells or fewer.
    let step, lo, hi;
    for (step of [1, 2, 5, 10, 20, 50]) {
      lo = Math.floor((min - pad) / step) * step;
      hi = Math.ceil((max + pad) / step) * step;
      if ((hi - lo) / step <= 9) break;
    }
    const at = n => (n - lo) / (hi - lo) * 100;
    lanes.parentElement.style.setProperty('--cell', `${step / (hi - lo) * 100}%`);
    yards.replaceChildren();
    for (let n = Math.ceil(lo / (step * 2)) * step * 2; n < hi; n += step * 2) {
      if (n < 0) continue;
      const mark = el('span', n);
      mark.style.left = `${at(n)}%`;
      yards.append(mark);
    }
    lanes.replaceChildren(...rows.map(p => {
      const li = el('li', null, 'lane' + (race.tops.includes(p) ? ' is-lead' : ''));
      li.style.setProperty('--x', at(+p.correct || 0));
      const track = el('span', null, 'lane-track');
      const spot = el('span', p.correct, 'lane-spot');
      spot.append(el('span', ' correct picks', 'sr-only'));
      track.append(spot);
      li.append(el('span', p.player, 'lane-name'), track);
      return li;
    }));
    if (!ran) {
      ran = true;
      lanes.classList.add('is-running');
      setTimeout(() => lanes.classList.remove('is-running'), 1500);
    }
  }

  /* ---------- who still has picks to make ---------- */
  function renderStillPicking(d) {
    const box = $('still-picking');
    const missing = d.submission.filter(r => r.status !== 'COMPLETE');
    box.hidden = !missing.length;
    if (!missing.length) return;
    const total = +d.meta.games_total || 0;
    box.replaceChildren(el('strong', 'Still picking: '),
      document.createTextNode(listJoin(missing.map(r => `${r.player} (${total - (+r.picks_in || 0)} to go)`)) + '.'));
  }

  /* ---------- right and wrong, game by game ---------- */
  function mark(p, g) {
    if (g.tie) return el('span', 'Tie', 'mark-none');
    const right = p.result ? p.result === 'correct' : p.pick === g.winner;
    if (!p.pick) return el('span', '–', 'mark-none');
    const m = el('span', right ? '✓' : '✕', 'mark ' + (right ? 'mark-right' : 'mark-wrong'));
    m.setAttribute('role', 'img');
    m.setAttribute('aria-label', right ? 'Right' : 'Wrong');
    return m;
  }

  function renderWeek(d, groups) {
    const week = d.meta.week;
    $('week-title').textContent = `Week ${week}, pick by pick`;
    const done = groups.final.filter(g => g.revealed).reverse();   // oldest first, left to right
    const head = $('week-head'), body = $('week-body'), sub = $('week-sub'), box = body.closest('.scroll');
    $('home-split').classList.toggle('is-stacked', done.length > 7);
    $('week-table').classList.toggle('sticky-first', done.length > 4);
    const allIn = d.submission.length && d.submission.every(r => r.status === 'COMPLETE');
    sub.hidden = Boolean(done.length);
    head.replaceChildren(el('th', 'Player'), el('th', 'Right'));   // total first, so it never scrolls away
    [...head.children].forEach(th => { th.scope = 'col'; });
    if (!done.length) {
      sub.textContent = `${allIn ? 'Everyone’s picks are in. ' : ''}Results fill in here as each game goes final.`;
      body.replaceChildren();
      box.hidden = true;
      return;
    }
    box.hidden = false;
    done.forEach(g => {
      const th = el('th', g.tie ? 'Tie' : abbr(g.winner)); th.scope = 'col';
      th.title = `${city(g.away)} ${g.away_score}, ${city(g.home)} ${g.home_score}`;
      head.append(th);
    });

    const rows = d.players.map(player => {
      const picks = done.map(g => g.picks.find(p => p.player === player));
      const right = picks.filter((p, i) => !done[i].tie && p.pick &&
        (p.result ? p.result === 'correct' : p.pick === done[i].winner)).length;
      return { player, picks, right };
    }).sort((a, b) => b.right - a.right || a.player.localeCompare(b.player));
    body.replaceChildren(...rows.map(r => {
      const tr = el('tr');
      const th = el('th', r.player); th.scope = 'row'; tr.append(th);
      const total = el('td'); total.append(el('b', r.right)); tr.append(total);
      r.picks.forEach((p, i) => { const td = el('td'); td.append(mark(p, done[i])); tr.append(td); });
      return tr;
    }));
  }

  /* ---------- games ---------- */
  function renderGames(groups) {
    const title = $('now-title'), list = $('now-list'), later = $('later');
    const { live, later: next } = groups;
    const link = v => NFL.gameRow(v, `/games/#game-${v.game}`);
    if (live.length) {
      title.textContent = 'On now';
      list.replaceChildren(...live.map(link));
      later.hidden = !next.length;
      $('later-list').replaceChildren(...next.map(link));
    } else {
      later.hidden = true;
      title.textContent = next.length ? 'Still to come' : 'All final';
      list.replaceChildren(...(next.length ? next.map(link) : groups.final.slice(0, 6).map(g => {
        const p = el('p', null, 'score-row');
        p.append(el('span', city(g.away), 'score-team' + (g.winner === g.away ? ' is-ahead' : '')));
        const mid = el('span', null, 'score-mid');
        mid.append(el('b', `${g.away_score}–${g.home_score}`));
        p.append(mid, el('span', city(g.home), 'score-team is-home' + (g.winner === g.home ? ' is-ahead' : '')));
        return p;
      })));
    }
  }

  /* ---------- the yellow flag: the week's best story ---------- */
  function story(d, groups) {
    const total = +d.meta.games_total || 0;
    if (total && +d.meta.games_final === total && d.weekly.length) {
      const best = Math.max(...d.weekly.map(p => +p.correct || 0));
      const won = d.weekly.filter(p => +p.correct === best);
      return [`${listJoin(won.map(p => p.player))} ${won.length > 1 ? 'share' : 'wins'} Week ${d.meta.week}`,
        `Best record: ${best}–${won[0].wrong}.`];
    }
    const scored = groups.final.filter(g => g.revealed && !g.tie);
    const right = g => g.picks.filter(p => p.pick === g.winner);
    const line = g => {
      const loser = g.winner === g.away ? g.home : g.away;
      const pts = [+g.away_score, +g.home_score].sort((a, b) => b - a).join('–');
      return { loser, pts };
    };
    const none = scored.find(g => !right(g).length);
    if (none) {
      const { loser, pts } = line(none);
      return [`Nobody called the ${nick(none.winner)}`, `${city(none.winner)} won ${pts}. Every pick was on ${city(loser)}.`];
    }
    const lone = scored.find(g => right(g).length === 1);
    if (lone) {
      const { loser, pts } = line(lone);
      return [`Only ${right(lone)[0].player} called the ${nick(lone.winner)}`, `${city(lone.winner)} beat ${city(loser)} ${pts}.`];
    }
    return null;
  }
  function renderStory(d, groups) {
    const box = $('callout'), s = story(d, groups);
    box.hidden = !s;
    if (!s) return;
    box.children[0].textContent = s[0];
    box.children[1].textContent = s[1];
  }

  NFL.start({
    needs: { feed: true, scores: true },
    render(d) {
      const race = NFL.seasonRace(d.season), groups = NFL.groupGames(d);
      renderHeadline(d, race);
      renderField(race);
      renderStillPicking(d);
      renderWeek(d, groups);
      renderGames(groups);
      renderStory(d, groups);
    },
    renderError() {
      $('race-sub').textContent = 'Live data isn’t loading right now. Trying again shortly.';
      $('lanes').closest('.field').classList.add('is-empty');
      $('lanes').replaceChildren(el('li', 'Standings are unavailable for the moment.', 'lanes-wait'));
      messageRow($('week-body'), 'Unavailable right now.', 1);
      $('now-list').replaceChildren(el('p', 'Games are unavailable right now.', 'empty'));
    }
  });
})();
