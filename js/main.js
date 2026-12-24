(function () {
  const SITE = window.SITE;
  const GAMES = window.GAMES;
  // The AI tests tab: ids point at GAMES, full entries live only on that tab
  const TESTS = (window.AI_TESTS || []).map((t) => (typeof t === "string" ? GAMES.find((g) => g.id === t) : t)).filter(Boolean);

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const LINK_LABELS = { youtube: "YouTube", twitch: "Twitch", tiktok: "TikTok", x: "X", instagram: "Instagram", discord: "Discord", itch: "itch.io" };
  // Brand icons from Simple Icons (CC0), simpleicons.org
  const SOCIAL_ICON = {
    youtube: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>',
    twitch: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg>',
    instagram: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg>',
    discord: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>',
    itch: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M3.13 1.338C2.08 1.96.02 4.328 0 4.95v1.03c0 1.303 1.22 2.45 2.325 2.45 1.33 0 2.436-1.102 2.436-2.41 0 1.308 1.07 2.41 2.4 2.41 1.328 0 2.362-1.102 2.362-2.41 0 1.308 1.137 2.41 2.466 2.41h.024c1.33 0 2.466-1.102 2.466-2.41 0 1.308 1.034 2.41 2.363 2.41 1.33 0 2.4-1.102 2.4-2.41 0 1.308 1.106 2.41 2.435 2.41C22.78 8.43 24 7.282 24 5.98V4.95c-.02-.62-2.082-2.99-3.13-3.612-3.253-.114-5.508-.134-8.87-.133-3.362 0-7.945.053-8.87.133zm6.376 6.477a2.74 2.74 0 0 1-.468.602c-.5.49-1.19.795-1.947.795a2.786 2.786 0 0 1-1.95-.795c-.182-.178-.32-.37-.446-.59-.127.222-.303.412-.486.59a2.788 2.788 0 0 1-1.95.795c-.092 0-.187-.025-.264-.052-.107 1.113-.152 2.176-.168 2.95v.005l-.006 1.167c.02 2.334-.23 7.564 1.03 8.85 1.952.454 5.545.662 9.15.663 3.605 0 7.198-.21 9.15-.664 1.26-1.284 1.01-6.514 1.03-8.848l-.006-1.167v-.004c-.016-.775-.06-1.838-.168-2.95-.077.026-.172.052-.263.052a2.788 2.788 0 0 1-1.95-.795c-.184-.178-.36-.368-.486-.59-.127.22-.265.412-.447.59a2.786 2.786 0 0 1-1.95.794c-.76 0-1.446-.303-1.948-.793a2.74 2.74 0 0 1-.468-.602 2.738 2.738 0 0 1-.463.602 2.787 2.787 0 0 1-1.95.794h-.16a2.787 2.787 0 0 1-1.95-.793 2.738 2.738 0 0 1-.464-.602zm-2.004 2.59v.002c.795.002 1.5 0 2.373.953.687-.072 1.406-.108 2.125-.107.72 0 1.438.035 2.125.107.873-.953 1.578-.95 2.372-.953.376 0 1.876 0 2.92 2.934l1.123 4.028c.832 2.995-.266 3.068-1.636 3.07-2.03-.075-3.156-1.55-3.156-3.025-1.124.184-2.436.276-3.748.277-1.312 0-2.624-.093-3.748-.277 0 1.475-1.125 2.95-3.156 3.026-1.37-.004-2.468-.077-1.636-3.072l1.122-4.027c1.045-2.934 2.545-2.934 2.92-2.934zM12 12.714c-.002.002-2.14 1.964-2.523 2.662l1.4-.056v1.22c0 .056.56.033 1.123.007.562.026 1.124.05 1.124-.008v-1.22l1.4.055C14.138 14.677 12 12.713 12 12.713z"/></svg>',
  };
  const ICON = {
    youtube: SOCIAL_ICON.youtube,
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
    external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  };
  const isPlayable = (g) => g.status === "playable" && g.play;
  const pageLink = (g) => `game.html?id=${encodeURIComponent(g.id)}`;

  function socialLinks(cls) {
    return Object.entries(SITE.links || {})
      .filter(([, url]) => url)
      .map(([k, url]) => {
        const label = LINK_LABELS[k] || k;
        const icon = SOCIAL_ICON[k];
        const inner = icon || esc(label);
        return `<a class="${cls} social s-${esc(k)}${k === "youtube" ? " yt" : ""}" href="${esc(url)}" target="_blank" rel="noopener" aria-label="${esc(label)}" title="${esc(label)}">${inner}</a>`;
      })
      .join("");
  }

  function cover(g, { badge = true, overlay = true } = {}) {
    const style = `--c1:${esc(g.colors?.[0])};--c2:${esc(g.colors?.[1])}`;
    const art = g.image
      ? `<img src="${esc(g.image)}" alt="" loading="lazy">`
      : `<div class="title-art">${esc(g.short || g.title)}</div>`;
    const b = !badge ? "" : isPlayable(g) ? `<span class="badge live">${g.pictures ? "Pictures" : "Play now"}</span>` : '<span class="badge dev">In development</span>';
    const o = !overlay ? "" : isPlayable(g) ? `<span class="bubble">${ICON.play}</span>` : '<span class="soon">Coming soon</span>';
    return `<div class="cover" style="${style}">${art}${b}${o}</div>`;
  }

  function card(g) {
    return `
      <a class="card reveal" href="${pageLink(g)}" data-id="${esc(g.id)}">
        ${cover(g)}
        <div class="body">
          <h3>${esc(g.title)}</h3>
          <p>${esc(g.tagline)}</p>
          <div class="meta">
            <span class="tag">${esc(g.genre)}</span><span class="tag">${esc(g.engine)}</span>
            <span class="go">${isPlayable(g) && !g.pictures ? "Play →" : "Details →"}</span>
          </div>
        </div>
      </a>`;
  }

  function header() {
    const el = document.getElementById("topbar");
    if (!el) return;
    const [first, ...rest] = SITE.name.split(" ");
    el.innerHTML = `
      <div class="wrap">
        <a class="brand" href="./" aria-label="${esc(SITE.name)}"><span class="logo" aria-hidden="true"></span><span>${esc(first)}</span>${rest.length ? `<span class="brand-rest"> ${esc(rest.join(" "))}</span>` : ""}</a>
        <nav class="nav-links">
          <a href="./#games" class="hide-sm">Games</a>
          <a href="competition.html" class="comp-link${document.body.dataset.page === "competition" ? " on" : ""}"><span class="hide-sm">Flynn </span>Jam 2</a>
          <a href="chat-game.html" class="chat-link${document.body.dataset.page === "chat-game" ? " on" : ""}">Chat<span class="hide-sm"> Game</span></a>
          <a href="benchmark.html" class="bench-link${document.body.dataset.page === "benchmark" ? " on" : ""}"><span class="hide-sm">BattleBot </span>Benchmark</a>
          <a href="ai-tests.html" class="tests-link${document.body.dataset.page === "ai-tests" ? " on" : ""}">AI tests<span class="hide-sm"> and games</span></a>
          ${socialLinks("")}
        </nav>
      </div>`;
  }

  function footer() {
    const el = document.getElementById("footer");
    if (!el) return;
    el.innerHTML = `
      <div class="wrap">
        <span>© ${new Date().getFullYear()} ${esc(SITE.name)} · Made live on stream</span>
        <span class="nav-links">${socialLinks("")}</span>
      </div>`;
  }

  // Fade things in as they scroll into view
  function reveal() {
    const els = document.querySelectorAll(".reveal:not(.in)");
    if (!("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en, i) => {
        if (!en.isIntersecting) return;
        setTimeout(() => en.target.classList.add("in"), Math.min(i, 6) * 60);
        io.unobserve(en.target);
      });
    }, { rootMargin: "0px 0px -40px 0px" });
    els.forEach((e) => io.observe(e));
    // Safety net: never leave anything invisible
    setTimeout(() => document.querySelectorAll(".reveal:not(.in)").forEach((e) => e.classList.add("in")), 1500);
  }

  function home() {
    document.getElementById("site-tagline").textContent = SITE.tagline;
    if (SITE.links?.youtube) {
      document.getElementById("hero-links").insertAdjacentHTML(
        "beforeend",
        `<a class="btn yt" href="${esc(SITE.links.youtube)}" target="_blank" rel="noopener">${ICON.youtube} Watch on YouTube</a>`
      );
    }

    const playable = GAMES.filter(isPlayable);
    const dev = GAMES.filter((g) => !isPlayable(g));
    const engines = new Set(GAMES.map((g) => g.engine));
    document.getElementById("stats").innerHTML = `
      <div class="stat"><b>${playable.length}</b>playable now</div>
      <div class="stat"><b>${dev.length}</b>in development</div>
      <div class="stat"><b>${engines.size}</b>engines</div>`;

    const f = GAMES.find((g) => g.id === SITE.featured) || playable[0];
    if (f) {
      document.getElementById("featured").innerHTML = `
        <a class="featured fire-hover" href="${pageLink(f)}">
          ${cover(f, { badge: false, overlay: false })}
          <div class="info">
            <div class="label">★ Featured</div>
            <h2>${esc(f.title)}</h2>
            <p>${esc(f.tagline)}</p>
            <span class="btn ${isPlayable(f) ? "play" : ""}">${ICON.play} ${isPlayable(f) ? "Play " + esc(f.short || f.title) : "See the game"}</span>
          </div>
        </a>`;
    }

    if (SITE.competitionBanner) {
      document.getElementById("games").insertAdjacentHTML(
        "afterbegin",
        `<a class="comp-teaser reveal" href="competition.html">
          <span class="label">New · Flynn Jam 2</span>
          <b>Made a game? Enter it and I'll play it live on stream January 2.</b>
          <span class="sub">Win $50 of Robux or a $50 gift card, plus your name on my overlay. Entries close Friday, January 1.</span>
          <span class="btn fire">Enter now</span>
        </a>`
      );
    }

    // Filters + search
    let filter = "all";
    const chips = [
      ["all", "All games", GAMES.length],
      ["play", "Play now", playable.length],
      ["dev", "In development", dev.length],
    ];
    const chipBox = document.getElementById("chips");
    chipBox.innerHTML = chips
      .map(([k, label, n]) => `<button class="chip" data-f="${k}" aria-pressed="${k === filter}">${label}<span class="n">${n}</span></button>`)
      .join("");
    const search = document.getElementById("search");

    function render() {
      const q = search.value.trim().toLowerCase();
      const match = (g) => !q || [g.title, g.short, g.genre, g.engine, g.tagline].join(" ").toLowerCase().includes(q);
      const p = playable.filter(match), d = dev.filter(match);
      const showP = filter !== "dev", showD = filter !== "play";
      document.getElementById("play").hidden = !showP || !p.length;
      document.getElementById("dev").hidden = !showD || !d.length;
      document.getElementById("play-grid").innerHTML = p.map(card).join("");
      document.getElementById("dev-grid").innerHTML = d.map(card).join("");
      document.getElementById("play-count").textContent = `${p.length} game${p.length === 1 ? "" : "s"}`;
      document.getElementById("dev-count").textContent = `${d.length} in the works`;
      document.getElementById("no-results").hidden = (showP && p.length) || (showD && d.length);
      reveal();
    }
    chipBox.addEventListener("click", (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      filter = b.dataset.f;
      chipBox.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", c === b));
      render();
    });
    search.addEventListener("input", render);
    render();

    if (SITE.links?.youtube) {
      document.getElementById("live-band").innerHTML = `
        <div class="live-band reveal">
          <div>
            <h2>Watch them get built live</h2>
            <p>Every game here is made on stream, from the first line of code to the boss fights. Come hang out, suggest features and play the builds as they happen.</p>
          </div>
          <a class="btn yt" href="${esc(SITE.links.youtube)}" target="_blank" rel="noopener">${ICON.youtube} Subscribe on YouTube</a>
        </div>`;
    }
    reveal();
  }

  function gamePage() {
    let id = new URLSearchParams(location.search).get("id");
    if (id === "daily-putt") id = "daily-swing"; // the game's old name: keep old links working
    if (id === "battlebot-benchmark") { location.replace("benchmark.html"); return; } // moved to its own tab
    const g = GAMES.find((x) => x.id === id) || TESTS.find((x) => x.id === id);
    const testOnly = !!g && !GAMES.includes(g);
    const main = document.getElementById("game");
    if (!g) {
      main.innerHTML = `<div class="game-head"><a class="back" href="./">← All games</a><h1>Game not found</h1></div>`;
      return;
    }
    document.title = `${g.title} · ${SITE.name}`;

    const playable = isPlayable(g);
    let player;
    if (playable && g.embed) {
      player = `
        <div class="player fire-hover" id="player">
          ${cover(g, { badge: false, overlay: false })}
          <div class="start">
            <button class="btn fire" id="start">${ICON.play} Play ${esc(g.short || g.title)}</button>
            <small>Runs in your browser. Best with a keyboard and mouse.</small>
          </div>
        </div>
        <div class="player-bar">
          <button class="btn" id="fullscreen" hidden>${ICON.expand} Fullscreen</button>
          <a class="btn" href="${esc(g.play)}" target="_blank" rel="noopener">${ICON.external} Open in a new tab</a>
          ${g.itch ? `<a class="btn" href="${esc(g.itch)}" target="_blank" rel="noopener">itch.io page</a>` : ""}
        </div>`;
    } else if (playable) {
      player = `
        <div class="player fire-hover">${cover(g, { badge: false, overlay: false })}
          <div class="start"><a class="btn fire" href="${esc(g.play)}" target="_blank" rel="noopener">${g.pictures ? "See the pictures" : `${ICON.play} Play ${esc(g.short || g.title)}`}</a></div>
        </div>`;
    } else {
      player = `<div class="player">${cover(g, { badge: true, overlay: false })}</div>`;
    }

    const facts = [
      ["Status", g.pictures ? "Pictures only" : playable ? "Playable now" : "In development"],
      ["Genre", g.genre],
      ["Made with", g.engine],
      g.controls ? ["Controls", g.controls] : null,
    ].filter(Boolean);

    const others = (testOnly ? TESTS : GAMES).filter((x) => x.id !== g.id).sort((a, b) => isPlayable(b) - isPlayable(a)).slice(0, 3);

    main.innerHTML = `
      <div class="game-head">
        <a class="back" href="${testOnly ? "ai-tests.html" : "./"}">← ${testOnly ? "AI tests and games" : "All games"}</a>
        <h1>${esc(g.title)}</h1>
        <p class="tagline">${esc(g.tagline)}</p>
        <div class="meta"><span class="tag">${esc(g.genre)}</span><span class="tag">${esc(g.engine)}</span></div>
      </div>
      ${player}
      <div class="game-body">
        <div class="panel">
          <h2>About</h2>
          ${(g.description || []).map((p) => `<p>${esc(p)}</p>`).join("")}
          ${playable ? "" : `<p class="note">This one is still being built, mostly live on stream. ${SITE.links?.youtube ? `<a href="${esc(SITE.links.youtube)}" target="_blank" rel="noopener">Follow along on YouTube</a>.` : "Check back soon."}</p>`}
        </div>
        <aside class="panel facts"><h2>Details</h2><dl>${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></aside>
      </div>
      <section class="more">
        <div class="section-head"><h2>More games</h2></div>
        <div class="grid small">${others.map(card).join("")}</div>
      </section>`;

    const start = document.getElementById("start");
    if (start) {
      start.addEventListener("click", () => {
        const box = document.getElementById("player");
        box.classList.remove("fire-hover");
        box.innerHTML = `<iframe src="${esc(g.play)}" title="${esc(g.title)}" allow="fullscreen; autoplay; gamepad; pointer-lock" allowfullscreen></iframe>`;
        box.querySelector("iframe").focus();
        const fs = document.getElementById("fullscreen");
        fs.hidden = false;
        fs.addEventListener("click", () => (box.requestFullscreen || box.webkitRequestFullscreen)?.call(box));
      });
    }
    reveal();
  }

  function aiTests() {
    document.getElementById("tests-grid").innerHTML = TESTS.map(card).join("");
    document.getElementById("tests-count").textContent = `${TESTS.length} build${TESTS.length === 1 ? "" : "s"}`;
    reveal();
  }

  header();
  footer();
  if (document.body.dataset.page === "ai-tests") aiTests();
  if (document.body.dataset.page === "home") home();
  if (document.body.dataset.page === "game") gamePage();
  if (document.body.dataset.page === "competition") reveal();
  if (document.body.dataset.page === "benchmark") {
    document.querySelectorAll("[data-link]").forEach((el) => {
      const url = SITE.links?.[el.dataset.link];
      if (url) el.href = url;
      else el.hidden = true;
    });
    // Chart tooltips (hover, or focus with the keyboard)
    const tip = document.getElementById("ch-tip");
    if (tip) {
      const show = (el, x, y) => {
        tip.textContent = el.dataset.tip;
        tip.hidden = false;
        const w = tip.offsetWidth, h = tip.offsetHeight;
        tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 14)) + "px";
        tip.style.top = Math.max(8, y - h - 12) + "px";
      };
      const hide = () => (tip.hidden = true);
      document.querySelectorAll("[data-tip]").forEach((el) => {
        el.addEventListener("pointermove", (e) => { e.stopPropagation(); show(el, e.clientX, e.clientY); });
        el.addEventListener("pointerleave", hide);
        el.addEventListener("focus", () => { const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top); });
        el.addEventListener("blur", hide);
      });
      addEventListener("scroll", hide, { passive: true });
    }
    reveal();
  }
})();
