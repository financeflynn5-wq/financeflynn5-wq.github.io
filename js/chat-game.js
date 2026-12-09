// Chat Makes the Game: lists the daily games from chat-games/games.json and plays them.
(function () {
  // The Discord channel people post ideas in. Change it here if you rename the channel.
  const CHANNEL = "#game-ideas";

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const color = (c, fallback) => (/^#[0-9a-f]{3,8}$/i.test(c || "") ? c : fallback);
  const nice = (d) =>
    new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const src = (g) => `chat-games/${g.date}/`;

  document.querySelectorAll("[data-cg=channel]").forEach((el) => (el.textContent = CHANNEL));
  document.querySelectorAll("[data-link]").forEach((el) => {
    const url = window.SITE?.links?.[el.dataset.link];
    if (url) el.href = url;
    else el.hidden = true;
  });

  function cover(g) {
    const [c1, c2] = g.colors || [];
    return `<div class="cover" style="--c1:${color(c1, "#ff7a2f")};--c2:${color(c2, "#3b1d6e")}"><div class="title-art">${esc(g.title)}</div></div>`;
  }

  function card(g) {
    return `
      <a class="card reveal" href="#play=${esc(g.date)}" data-date="${esc(g.date)}">
        ${cover(g)}
        <div class="body">
          <h3>${esc(g.title)}</h3>
          <p>${esc(g.tagline)}</p>
          <div class="meta"><span class="tag">${esc(nice(g.date))}</span><span class="go">Play →</span></div>
        </div>
      </a>`;
  }

  function play(g, scroll) {
    const box = document.getElementById("cg-player");
    document.getElementById("cg-player-section").hidden = false;
    document.getElementById("cg-player-title").textContent = g.title;
    box.innerHTML = `
      ${cover(g)}
      <div class="start">
        <button class="btn fire" id="cg-start">Play ${esc(g.title)}</button>
        <small>${esc(g.controls || "Runs in your browser.")}</small>
      </div>`;
    document.getElementById("cg-start").addEventListener("click", () => {
      // sandbox: the game can run scripts but can't reach this page, cookies or other sites
      box.innerHTML = `<iframe src="${src(g)}" title="${esc(g.title)}" sandbox="allow-scripts allow-pointer-lock" allow="fullscreen; autoplay; gamepad" allowfullscreen></iframe>`;
      box.querySelector("iframe").focus();
    });
    document.getElementById("cg-newtab").href = src(g);
    const themes = (g.themes || []).map(esc).join(", ");
    const credits = (g.credits || []).map(esc).join(", ");
    const pk = g.picked || {};
    const slots = [["Theme", pk.theme], ["Goal", pk.goal], ["Mechanic", pk.mechanic], ["Twist", pk.twist]].filter(([, v]) => v);
    document.getElementById("cg-credits").innerHTML = `
      <p><b>Made from chat's ideas on ${esc(nice(g.date))}.</b> ${g.ideas ? `${esc(g.ideas)} ideas went in.` : ""}</p>
      ${g.why ? `<p>${esc(g.why)}</p>` : ""}
      ${slots.length ? `<dl class="cg-picked">${slots.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
      ${themes ? `<p>Themes chat suggested: ${themes}</p>` : ""}
      ${credits ? `<p>Ideas from: ${credits}</p>` : ""}`;
    if (scroll) document.getElementById("cg-player-section").scrollIntoView({ behavior: "smooth" });
  }

  document.getElementById("cg-fullscreen").addEventListener("click", () => {
    const box = document.getElementById("cg-player");
    (box.requestFullscreen || box.webkitRequestFullscreen)?.call(box);
  });

  fetch("chat-games/games.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => [])
    .then((list) => {
      const games = (Array.isArray(list) ? list : []).filter((g) => g && okDate(g.date) && g.title);
      const latest = games[0];
      const slot = document.getElementById("cg-latest");
      if (!latest) {
        slot.innerHTML = `
          <div class="featured">
            <div class="cover" style="--c1:#ff7a2f;--c2:#3b1d6e"><div class="title-art">Coming soon</div></div>
            <div class="info">
              <div class="label">★ The first chat game</div>
              <h2>Your idea could be first</h2>
              <p>The first game gets built the morning after the first ideas come in.</p>
            </div>
          </div>`;
        return;
      }
      slot.innerHTML = `
        <a class="featured fire-hover" href="#play=${esc(latest.date)}">
          ${cover(latest)}
          <div class="info">
            <div class="label">★ Newest chat game · ${esc(nice(latest.date))}</div>
            <h2>${esc(latest.title)}</h2>
            <p>${esc(latest.tagline)}</p>
            <span class="btn play">Play ${esc(latest.title)}</span>
          </div>
        </a>`;
      document.getElementById("cg-archive-section").hidden = false;
      document.getElementById("cg-archive").innerHTML = games.map(card).join("");
      document.getElementById("cg-count").textContent = `${games.length} game${games.length === 1 ? "" : "s"}`;

      const fromHash = () => {
        const d = (location.hash.match(/^#play=(\d{4}-\d{2}-\d{2})$/) || [])[1];
        const g = games.find((x) => x.date === d);
        if (g) play(g, true);
      };
      window.addEventListener("hashchange", fromHash);
      if (location.hash.startsWith("#play=")) fromHash();
      else play(latest, false);
    })
    .finally(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("in")));
})();
