// Token Radar's dashboard: one static page, no framework and no network.
//
// It reads window.RADAR (written by main.ts from the same board.json the gate checks), ranks the
// pre-token protocols by the radar-2 model, and lets a reader search, filter, sort and open any row's
// detail: the model's arithmetic and a seven-step farm plan, both derived from the protocol's own
// record. The model sandbox changes the constants and re-ranks the board live, so the model's
// sensitivity is visible rather than asserted.

(function () {
  'use strict';

  var DATA = window.RADAR || null;
  var app = document.getElementById('app');

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function money(n) {
    if (n === null || n === undefined) return '—';
    var abs = Math.abs(n);
    if (abs >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (abs >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (abs >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + String(Math.round(n));
  }

  function moneyFull(n) {
    if (n === null || n === undefined) return '—';
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function pct(v) {
    if (v === null || v === undefined) return '—';
    return (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
  }

  function ageText(days) {
    if (days === null || days === undefined) return 'unknown';
    return days + ' d';
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  // ---- The model, as the page runs it (the same arithmetic as lib/model.ts) ----

  function impliedFor(row, model) {
    var growthPct = clamp(row.change_7d === null ? 0 : row.change_7d, model.growth_floor, model.growth_cap);
    var growthMult = 1 + (growthPct / 100) * model.growth_weight;
    var age = row.age_days === null ? model.unknown_age_days : row.age_days;
    var maturityMult = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var breadthMult = 1 + model.breadth_step * Math.min(Math.max(row.chains.length, 1) - 1, model.breadth_cap_chains);
    var implied = Math.max(1, Math.round(row.tvl_usd * model.base_multiple * growthMult * maturityMult * breadthMult));
    return { implied: implied, growthPct: growthPct, growthMult: round4(growthMult), maturityMult: round4(maturityMult), breadthMult: round4(breadthMult) };
  }

  // ---- The farm plan, as the page derives it (the same derivation as lib/model.ts) ----

  function capitalFor(row) {
    if (row.tvl_usd >= 5e9) return 250;
    if (row.tvl_usd >= 1e9) return 150;
    if (row.tvl_usd >= 1e8) return 100;
    return 50;
  }

  function holdDaysFor(age) {
    if (age === null) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function gasFor(chain) {
    var c = String(chain).toLowerCase();
    if (c === 'ethereum') return 10;
    if (c === 'solana') return 1;
    if (c === 'arbitrum' || c === 'optimism' || c === 'base' || c === 'polygon' || c === 'avalanche') return 2;
    if (c === 'binance') return 1;
    return 3;
  }

  function actionFor(row, capital, chain) {
    var c = String(row.category || '').toLowerCase();
    var name = row.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }

  function farmSteps(row) {
    var chain = row.chains.length > 0 ? row.chains[0] : 'its main chain';
    var capital = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var gas = gasFor(chain);
    var steps = [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(row, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas on ' + chain, time: '15 minutes to set up' },
      { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $' + gas + ' of gas a week on ' + chain, time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Open the protocol's own points or rewards page once a week and watch for snapshot or season announcements.", cost: 'nothing to check', time: '5 minutes a week' },
      { text: 'Claim only from a link the protocol itself publishes, check the domain first, and never pay anyone to claim for you.', cost: 'about $' + gas + ' of gas to claim on ' + chain, time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ];
    return steps.map(function (s) {
      var t = s.text + ' Cost: ' + s.cost + '. Time: ' + s.time + '.';
      if (t.length > 600) t = t.slice(0, 596) + '...';
      if (t.length < 20) t = t + " Hold the position and check the protocol's own page.";
      return t;
    });
  }

  // ---- State, read from and written to the hash, so a view is a link ----

  function readHash() {
    var out = {};
    var raw = String(window.location.hash || '').replace(/^#/, '');
    raw.split('&').forEach(function (pair) {
      var i = pair.indexOf('=');
      if (i < 0) return;
      out[decodeURIComponent(pair.slice(0, i))] = decodeURIComponent(pair.slice(i + 1));
    });
    return out;
  }

  function writeHash(state) {
    var parts = [];
    if (state.tab && state.tab !== 'board') parts.push('tab=' + encodeURIComponent(state.tab));
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    if (state.cat) parts.push('cat=' + encodeURIComponent(state.cat));
    if (state.chain) parts.push('chain=' + encodeURIComponent(state.chain));
    if (state.sort && state.sort !== 'implied') parts.push('sort=' + encodeURIComponent(state.sort));
    if (state.dir && state.dir !== 'desc') parts.push('dir=' + encodeURIComponent(state.dir));
    if (state.sel) parts.push('sel=' + encodeURIComponent(state.sel));
    var h = parts.length ? '#' + parts.join('&') : '#';
    if (window.location.hash !== h) window.history.replaceState(null, '', h);
  }

  var hash = readHash();
  var state = {
    tab: hash.tab || 'board',
    q: hash.q || '',
    cat: hash.cat || '',
    chain: hash.chain || '',
    sort: hash.sort || 'implied',
    dir: hash.dir || 'desc',
    sel: hash.sel || '',
    model: {
      base_multiple: DATA ? DATA.model.base_multiple : 0.25,
      growth_weight: DATA ? DATA.model.growth_weight : 0.5,
      growth_floor: DATA ? DATA.model.growth_floor : -60,
      growth_cap: DATA ? DATA.model.growth_cap : 120,
      maturity_floor: DATA ? DATA.model.maturity_floor : 0.6,
      maturity_range: DATA ? DATA.model.maturity_range : 0.4,
      maturity_days: DATA ? DATA.model.maturity_days : 1095,
      unknown_age_days: DATA ? DATA.model.unknown_age_days : 365,
      breadth_step: DATA ? DATA.model.breadth_step : 0.04,
      breadth_cap_chains: DATA ? DATA.model.breadth_cap_chains : 5
    },
    modelAdjusted: false
  };

  function modelIsDefault() {
    if (!DATA) return true;
    var m = DATA.model;
    return state.model.base_multiple === m.base_multiple && state.model.growth_weight === m.growth_weight && state.model.breadth_step === m.breadth_step;
  }

  // The board under the current model: implied values recomputed, ranks re-issued.
  function currentRows() {
    var rows = DATA.rows.map(function (r) {
      var calc = impliedFor(r, state.model);
      return {
        rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
        tvl_usd: r.tvl_usd, change_7d: r.change_7d, mcap_usd: r.mcap_usd, listed_at: r.listed_at,
        age_days: r.age_days, implied_value_usd: calc.implied, watchlist: r.watchlist,
        growthPct: calc.growthPct, growthMult: calc.growthMult, maturityMult: calc.maturityMult, breadthMult: calc.breadthMult
      };
    });
    rows.sort(function (a, b) { return b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0); });
    rows.forEach(function (r, i) { r.rank = i + 1; });
    return rows;
  }

  function visibleRows(rows) {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (state.tab === 'watchlist' && !r.watchlist) return false;
      if (state.cat && (r.category || '') !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    var dir = state.dir === 'asc' ? 1 : -1;
    var val = function (r) {
      if (key === 'name') return r.name.toLowerCase();
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'change') return r.change_7d === null ? -Infinity : r.change_7d;
      if (key === 'age') return r.age_days === null ? -Infinity : r.age_days;
      if (key === 'rank') return r.rank;
      return r.implied_value_usd;
    };
    out.sort(function (a, b) {
      var va = val(a), vb = val(b);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return a.slug < b.slug ? -1 : 1;
    });
    return out;
  }

  // ---- Rendering ----

  function sortArrow(key) {
    if (state.sort !== key) return '';
    return state.dir === 'asc' ? ' ↑' : ' ↓';
  }

  function th(key, label) {
    return '<th><button type="button" data-sort="' + key + '">' + esc(label) + sortArrow(key) + '</button></th>';
  }

  function changeCell(v) {
    if (v === null || v === undefined) return '<td class="num">—</td>';
    return '<td class="num ' + (v >= 0 ? 'pos' : 'neg') + '">' + esc(pct(v)) + '</td>';
  }

  function rowHtml(r, maxImplied) {
    var pctBar = maxImplied > 0 ? Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 100)) : 0;
    return '<tr data-slug="' + esc(r.slug) + '" data-selected="' + (state.sel === r.slug ? 'true' : 'false') + '">' +
      '<td class="num">' + r.rank + '</td>' +
      '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.slug) + (r.watchlist ? ' <span class="badge">watchlist</span>' : '') + '</span></div></td>' +
      '<td>' + esc(r.category || '—') + '</td>' +
      '<td class="sub">' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
      '<td class="num">' + esc(money(r.tvl_usd)) + '</td>' +
      changeCell(r.change_7d) +
      '<td class="num">' + esc(ageText(r.age_days)) + '</td>' +
      '<td><div class="implied"><span class="num">' + esc(money(r.implied_value_usd)) + '</span><span class="bar"><i style="width:' + pctBar + '%"></i></span></div></td>' +
      '</tr>';
  }

  function liveRowHtml(r) {
    return '<tr data-slug="' + esc(r.slug) + '" data-selected="' + (state.sel === r.slug ? 'true' : 'false') + '">' +
      '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.slug) + ' <span class="badge live">live token</span></span></div></td>' +
      '<td>' + esc(r.category || '—') + '</td>' +
      '<td class="sub">' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
      '<td class="num">' + esc(money(r.tvl_usd)) + '</td>' +
      '<td class="num">' + esc(money(r.mcap_usd)) + '</td>' +
      changeCell(r.change_7d) +
      '</tr>';
  }

  function detailHtml(r) {
    var base = r.tvl_usd * state.model.base_multiple;
    var steps = farmSteps(r);
    var stepsHtml = steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    return '<div class="detail-head"><div><span class="sub">rank #' + r.rank + (r.watchlist ? ' · <span class="badge">watchlist</span>' : '') + '</span>' +
      '<h2>' + esc(r.name) + '</h2><div class="sub">' + esc(r.slug) + ' · ' + esc(r.category || 'uncategorised') + ' · ' + esc(r.chains.join(', ') || 'no chain listed') + '</div></div>' +
      '<button type="button" class="close" data-close>Close</button></div>' +
      '<div class="detail-section"><h3>The value, shown working</h3><div class="equation">' +
      '<div><span>TVL ' + esc(money(r.tvl_usd)) + ' × ' + state.model.base_multiple + '</span><b>' + esc(moneyFull(base)) + '</b></div>' +
      '<div><span>7-day growth ' + esc(pct(r.change_7d)) + ' → growth ×' + r.growthMult.toFixed(4) + '</span><b>× ' + r.growthMult.toFixed(2) + '</b></div>' +
      '<div><span>age ' + esc(ageText(r.age_days)) + ' → maturity ×' + r.maturityMult.toFixed(4) + '</span><b>× ' + r.maturityMult.toFixed(2) + '</b></div>' +
      '<div><span>' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ' → breadth ×' + r.breadthMult.toFixed(4) + '</span><b>× ' + r.breadthMult.toFixed(2) + '</b></div>' +
      '<div><span>implied value</span><b>' + esc(moneyFull(r.implied_value_usd)) + '</b></div>' +
      '</div><p style="margin-top:12px">Implied value is the model&rsquo;s claim about what a launch could be worth, not a prediction. It follows only from this protocol&rsquo;s own snapshot figures, and it changes when the sandbox constants change.</p></div>' +
      '<div class="detail-section"><h3>Farm plan · 7 steps</h3><ol class="steps">' + stepsHtml + '</ol>' +
      '<p style="margin-top:12px">The plan is derived from this protocol&rsquo;s category, its chains, its TVL and its age. A launch is never guaranteed: farm only funds you can afford to leave in the position, and never pay anyone to claim for you.</p></div>';
  }

  function render() {
    if (!DATA) {
      app.innerHTML = '<div class="shell"><div class="panel empty"><h1>Token Radar</h1><p>No data was loaded. The page reads data.js, written by the radar program from the snapshot.</p></div></div>';
      app.setAttribute('aria-busy', 'false');
      return;
    }
    var rows = currentRows();
    var maxImplied = rows.length ? rows[0].implied_value_usd : 0;
    var median = rows.length ? rows[Math.floor(rows.length / 2)].implied_value_usd : 0;
    var categories = [];
    var chains = [];
    rows.forEach(function (r) {
      if (r.category && categories.indexOf(r.category) < 0) categories.push(r.category);
      r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
    });
    categories.sort();
    chains.sort();

    var catOptions = '<option value="">All categories</option>' + categories.map(function (c) {
      return '<option value="' + esc(c) + '"' + (state.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var chainOptions = '<option value="">All chains</option>' + chains.map(function (c) {
      return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');

    var isLive = state.tab === 'live';
    var body;
    if (isLive) {
      var live = DATA.live.slice();
      var q = state.q.trim().toLowerCase();
      var liveRows = live.filter(function (r) {
        if (state.cat && (r.category || '') !== state.cat) return false;
        if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
        if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      body = liveRows.length
        ? '<div class="panel"><div class="table-wrap"><table class="live-table"><thead><tr><th>Protocol</th><th>Category</th><th>Chains</th><th>TVL</th><th>Market cap</th><th>7-day</th></tr></thead><tbody>' + liveRows.map(liveRowHtml).join('') + '</tbody></table></div></div>'
        : '<div class="panel empty"><h2>Nothing matches</h2><p>Try a different search or clear the filters.</p><button type="button" class="button" data-reset-filters>Clear filters</button></div>';
      var liveCount = liveRows.length + ' of ' + live.length + ' live-token protocols';
      var countText = liveCount;
    } else {
      var vis = visibleRows(rows);
      body = vis.length
        ? '<div class="panel"><div class="table-wrap"><table class="board-table"><thead><tr>' + th('rank', 'Rank') + '<th>Protocol</th><th>Category</th><th>Chains</th>' + th('tvl', 'TVL') + th('change', '7-day') + th('age', 'Age') + th('implied', 'Implied value') + '</tr></thead><tbody>' + vis.map(function (r) { return rowHtml(r, maxImplied); }).join('') + '</tbody></table></div></div>'
        : '<div class="panel empty"><h2>Nothing matches</h2><p>Try a different search or clear the filters.</p><button type="button" class="button" data-reset-filters>Clear filters</button></div>';
      var countText = vis.length + ' of ' + rows.length + ' ranked rows';
    }

    var selected = null;
    if (state.sel) {
      var found = rows.filter(function (r) { return r.slug === state.sel; })[0];
      if (found) selected = found;
    }

    var m = state.model;
    app.innerHTML =
      '<div class="shell">' +
      '<header class="top"><div class="brand"><span class="mark"></span><span class="brand-name">Token Radar</span></div>' +
      '<div class="top-meta"><span>' + esc(DATA.source) + '</span><span>as of ' + esc(DATA.as_of) + '</span><span>model ' + esc(DATA.model_version) + '</span></div></header>' +
      '<section class="lede"><div><h1>Pre-token protocols, ranked by what a launch could be worth.</h1>' +
      '<p>Every protocol in the snapshot that <b>records no token</b> — no market cap, no CoinGecko id, no symbol — and does not wrap, bridge or stake a token that already trades is scored from its own figures: TVL, seven-day growth, how long it has run, and how many chains it reaches. The whole watchlist is ranked, plus every other pre-token protocol in the snapshot the model can rank (' + DATA.early_size + ' more). Protocols that already trade are kept apart, in the Live token view, at the market&rsquo;s own values.</p></div>' +
      '<div class="facts">' +
      '<div class="fact"><span>Protocols scanned</span><b>' + DATA.protocol_count + '</b></div>' +
      '<div class="fact"><span>Watchlist floor</span><b>' + esc(money(DATA.floor_usd)) + ' TVL</b></div>' +
      '<div class="fact"><span>Watchlist ranked</span><b>' + DATA.watchlist_size + ' of ' + DATA.watchlist_size + '</b></div>' +
      '<div class="fact"><span>Other pre-token ranked</span><b>' + DATA.early_size + '</b></div>' +
      '<div class="fact"><span>Live-token set</span><b>' + DATA.live_size + '</b></div>' +
      '</div></section>' +
      '<section class="stats">' +
      '<div class="stat"><b>' + DATA.board_size + '</b><span>ranked pre-token rows</span></div>' +
      '<div class="stat"><b>' + esc(money(rows.length ? rows[0].implied_value_usd : 0)) + '</b><span>top implied value</span></div>' +
      '<div class="stat"><b>' + esc(money(median)) + '</b><span>median implied value</span></div>' +
      '<div class="stat"><b class="up">' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '</b><span>watchlist covered</span></div>' +
      '</section>' +
      '<section class="panel model"><div class="model-head"><h2>How the value is worked out</h2><p>radar-2 · same function for every row · no name is special-cased</p></div>' +
      '<div class="formula">implied = TVL × <b>' + m.base_multiple + '</b> × (1 + clamped 7-day growth × <b>' + m.growth_weight + '</b>) × (0.6 + min(age, 1095) / 1095 × 0.4) × (1 + <b>' + m.breadth_step + '</b> × min(chains − 1, 5))</div>' +
      '<div class="sandbox">' +
      '<label>Base multiple — TVL × <b id="sb-base">' + m.base_multiple.toFixed(2) + '</b><input type="range" id="sb-base-in" min="0.10" max="0.50" step="0.01" value="' + m.base_multiple + '"></label>' +
      '<label>Growth weight — 7-day growth × <b id="sb-growth">' + m.growth_weight.toFixed(2) + '</b><input type="range" id="sb-growth-in" min="0" max="1" step="0.05" value="' + m.growth_weight + '"></label>' +
      '<label>Breadth step — per extra chain × <b id="sb-breadth">' + m.breadth_step.toFixed(2) + '</b><input type="range" id="sb-breadth-in" min="0" max="0.08" step="0.01" value="' + m.breadth_step + '"></label>' +
      '</div>' +
      '<div class="sandbox-foot"><span>Move a slider and the board re-ranks live.</span>' + (state.modelAdjusted ? '<span class="note">Model adjusted from the submitted radar-2 defaults.</span>' : '<span>Defaults are the submitted radar-2 constants.</span>') + '<button type="button" class="button" data-reset-model>Reset model</button></div>' +
      '</section>' +
      '<section class="controls">' +
      '<div class="field"><label for="q">Search</label><input id="q" type="search" placeholder="Name, slug or category" value="' + esc(state.q) + '"></div>' +
      '<div class="field"><label for="cat">Category</label><select id="cat">' + catOptions + '</select></div>' +
      '<div class="field"><label for="chain">Chain</label><select id="chain">' + chainOptions + '</select></div>' +
      '<div class="tabs" role="group" aria-label="Views">' +
      '<button type="button" data-tab="board" aria-pressed="' + (state.tab === 'board' ? 'true' : 'false') + '">Pre-token</button>' +
      '<button type="button" data-tab="watchlist" aria-pressed="' + (state.tab === 'watchlist' ? 'true' : 'false') + '">Watchlist</button>' +
      '<button type="button" data-tab="live" aria-pressed="' + (state.tab === 'live' ? 'true' : 'false') + '">Live tokens</button>' +
      '</div>' +
      '<span class="count">' + esc(countText) + '</span>' +
      '</section>' +
      body +
      '<footer class="foot"><p><b>How to read this page.</b> A high implied value means the protocol has a lot of TVL, is growing, has run a long time without a token, and reaches many chains — it is not a promise that a token will launch, or at what price. Farm plans are derived from each protocol&rsquo;s category, chains, TVL and age, and every step states its cost and time.</p>' +
      '<p>Source: ' + esc(DATA.source) + '. The snapshot is sealed: the same input always produces the same board.</p></footer>' +
      '</div>' +
      '<aside class="detail" id="detail" ' + (selected ? '' : 'hidden') + '>' + (selected ? detailHtml(selected) : '') + '</aside>';

    app.setAttribute('aria-busy', 'false');
    writeHash(state);
    bind();
  }

  // ---- Events ----

  function bind() {
    var q = document.getElementById('q');
    if (q) q.addEventListener('input', function () {
      var caret = q.selectionStart;
      state.q = q.value;
      render();
      var again = document.getElementById('q');
      if (again) { again.focus(); again.setSelectionRange(caret, caret); }
    });
    var cat = document.getElementById('cat');
    if (cat) cat.addEventListener('change', function () { state.cat = cat.value; render(); });
    var chain = document.getElementById('chain');
    if (chain) chain.addEventListener('change', function () { state.chain = chain.value; render(); });

    document.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); render(); });
    });
    document.querySelectorAll('[data-sort]').forEach(function (b) {
      b.addEventListener('click', function () {
        var key = b.getAttribute('data-sort');
        if (state.sort === key) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
        else { state.sort = key; state.dir = key === 'name' ? 'asc' : 'desc'; }
        render();
      });
    });
    document.querySelectorAll('.board-table tbody tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { state.sel = tr.getAttribute('data-slug'); render(); });
    });
    document.querySelectorAll('[data-reset-filters]').forEach(function (b) {
      b.addEventListener('click', function () { state.q = ''; state.cat = ''; state.chain = ''; render(); });
    });
    var resetModel = document.querySelector('[data-reset-model]');
    if (resetModel) resetModel.addEventListener('click', function () {
      state.model.base_multiple = DATA.model.base_multiple;
      state.model.growth_weight = DATA.model.growth_weight;
      state.model.breadth_step = DATA.model.breadth_step;
      state.modelAdjusted = false;
      render();
    });
    var close = document.querySelector('[data-close]');
    if (close) close.addEventListener('click', function () { state.sel = ''; render(); });

    [['sb-base-in', 'sb-base', 'base_multiple'], ['sb-growth-in', 'sb-growth', 'growth_weight'], ['sb-breadth-in', 'sb-breadth', 'breadth_step']].forEach(function (pair) {
      var input = document.getElementById(pair[0]);
      var label = document.getElementById(pair[1]);
      if (!input || !label) return;
      // 'change' fires on release, so a drag is not interrupted by the re-render.
      input.addEventListener('change', function () {
        state.model[pair[2]] = parseFloat(input.value);
        label.textContent = parseFloat(input.value).toFixed(2);
        state.modelAdjusted = !modelIsDefault();
        render();
      });
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.sel) { state.sel = ''; render(); }
  });

  render();
})();
