// JLM JAM 2026 opening deck: navigation, presenter window, locked theme reveal.
(() => {
  const PRESENTER = new URLSearchParams(location.search).has("presenter");
  const stage = document.getElementById("stage");
  const slides = [...document.querySelectorAll(".slide")];
  const NOTES = JSON.parse(document.getElementById("notes").textContent);
  const LOCKED = JSON.parse(document.getElementById("locked").textContent);
  const KEY = "jlm-jam-2026-theme-pass";
  const chan = "BroadcastChannel" in window ? new BroadcastChannel("jlm-jam-2026-deck") : null;
  let idx = 0, step = 0, theme = null;

  // ---------- theme decryption ----------
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function unlock(pass) {
    try {
      const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
      const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(LOCKED.salt), iterations: LOCKED.iter, hash: "SHA-256" },
        base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(LOCKED.iv) }, key, b64(LOCKED.ct));
      theme = JSON.parse(new TextDecoder().decode(plain));
      localStorage.setItem(KEY, pass);
      return true;
    } catch (e) { return false; }
  }
  async function ensureTheme() {
    if (theme) return true;
    const saved = localStorage.getItem(KEY);
    return saved ? unlock(saved) : false;
  }
  function fillTheme() {
    const t = document.querySelector(".themeslide .themetext");
    if (!theme || !t) return;
    t.querySelector(".en").textContent = theme.en;
    t.querySelector(".he").textContent = theme.he;
  }

  // ---------- audience view ----------
  function fit() {
    const s = Math.min(innerWidth / 1600, innerHeight / 900);
    stage.style.setProperty("--s", s);
  }
  // The theme slide has a cover step only while the theme is locked. Once it is unlocked on this
  // computer, arriving on the slide shows the theme straight away (no cover, no prompt).
  const isTheme = (i) => slides[i].classList.contains("themeslide");
  function steps(i) { return isTheme(i) && theme ? 0 : +(slides[i].dataset.steps || 0); }
  async function show(i, st = 0, broadcast = true) {
    const from = idx;
    idx = Math.max(0, Math.min(slides.length - 1, i));
    if (isTheme(idx)) await ensureTheme();
    step = Math.max(0, Math.min(steps(idx), st));
    const sl = slides[idx];
    let reveal = false;
    if (isTheme(idx)) {
      if (theme) { fillTheme(); reveal = true; if (from !== idx || !sl.classList.contains("on")) sl.classList.add("nocurtain"); }
      else if (st > 0) askUnlock();
    }
    slides.forEach((s, k) => s.classList.toggle("on", k === idx));
    document.querySelectorAll(".themeslide").forEach((s) => s.classList.toggle("revealed", s === sl && reveal));
    history.replaceState(null, "", "#" + (idx + 1));
    if (broadcast && chan) chan.postMessage({ type: "state", idx, step, locked: !theme && !localStorage.getItem(KEY) });
  }
  const next = () => (step < steps(idx) ? show(idx, step + 1) : idx < slides.length - 1 && show(idx + 1, 0));
  const prev = () => (step > 0 ? show(idx, step - 1) : idx > 0 && show(idx - 1, steps(idx - 1)));

  let unlockBox;
  function askUnlock() {
    if (!unlockBox) {
      unlockBox = document.createElement("form");
      unlockBox.className = "unlock";
      unlockBox.innerHTML = '<input type="password" placeholder="Theme passphrase" autocomplete="off"><button>Unlock</button>';
      unlockBox.onsubmit = async (e) => {
        e.preventDefault();
        if (await unlock(unlockBox.querySelector("input").value.trim())) { unlockBox.classList.remove("show"); fillTheme(); if (isTheme(idx)) show(idx, 1); else toast("Theme unlocked on this browser ✓"); }
        else unlockBox.querySelector("input").value = "";
      };
      unlockBox.addEventListener("keydown", (e) => e.stopPropagation());
      document.body.appendChild(unlockBox);
    }
    unlockBox.classList.add("show");
    unlockBox.querySelector("input").focus();
  }

  function toast(msg) {
    const t = document.createElement("div");
    t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add("gone"), 2500);
    setTimeout(() => t.remove(), 3200);
  }

  // ---------- keyboard (both views) ----------
  let typed = "";
  function onKey(e, go) {
    if (e.target.matches && e.target.matches("input")) return;
    const k = e.key;
    if (/^[0-9]$/.test(k)) { typed += k; return; }
    if (k === "Enter" && typed) { go.jump(+typed - 1); typed = ""; e.preventDefault(); return; }
    typed = "";
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n"].includes(k)) { go.next(); e.preventDefault(); }
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p"].includes(k)) { go.prev(); e.preventDefault(); }
    else if (k === "Home") go.jump(0);
    else if (k === "End") go.jump(slides.length - 1);
    else if (k === "f" || k === "F") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    else if ((k === "u" || k === "U") && !PRESENTER) ensureTheme().then((ok) => (ok ? toast("Theme unlocked on this browser ✓") : askUnlock()));
    else if ((k === "s" || k === "S") && !PRESENTER) window.open(location.pathname + "?presenter", "jam-presenter", "width=1280,height=760");
  }

  if (!PRESENTER) {
    fit();
    addEventListener("resize", fit);
    const go = { next, prev, jump: (i) => show(i, 0) };
    addEventListener("keydown", (e) => onKey(e, go));
    stage.addEventListener("click", () => next());
    if (chan) chan.onmessage = ({ data }) => {
      if (data.type === "next") next();
      else if (data.type === "prev") prev();
      else if (data.type === "goto") show(data.idx, data.step || 0);
      else if (data.type === "hello") show(idx, step);
      else if (data.type === "unlocked") ensureTheme().then(fillTheme);
    };
    const hint = document.getElementById("hint");
    setTimeout(() => hint.classList.add("gone"), 6000);
    // private link: …/deck/#unlock=<passphrase> stores the passphrase and drops it from the address bar
    const m = location.hash.match(/^#unlock=(.+)$/);
    const start = parseInt(location.hash.slice(1), 10);
    (async () => {
      if (m) {
        history.replaceState(null, "", "#1");
        toast((await unlock(decodeURIComponent(m[1]))) ? "Theme unlocked on this browser ✓" : "That unlock link didn’t work");
      }
      await ensureTheme(); fillTheme();
      show(Number.isFinite(start) ? start - 1 : 0, 0);
    })();
    return;
  }

  // ---------- presenter window ----------
  document.body.classList.add("presenter");
  document.title = "Presenter · JLM JAM 2026";
  const pv = document.createElement("div");
  pv.className = "pv";
  pv.innerHTML = `
    <div class="pv-top"><button data-a="prev">◀ Back</button><button data-a="next">Next ▶</button>
      <span class="count"></span><span class="clock"></span><button data-a="reset">Reset timer</button><span class="timer">00:00</span></div>
    <div><p class="label">NOW</p><div class="frame now"></div></div>
    <div class="right"><div><p class="label">NEXT</p><div class="nextwrap"></div></div>
      <p class="label">NOTES</p><div class="notes"></div>
      <form class="lock"><span class="lockmsg"></span><input type="password" placeholder="Theme passphrase" autocomplete="off"><button>Unlock</button></form></div>`;
  document.body.appendChild(pv);
  const $ = (s) => pv.querySelector(s);
  const send = (m) => chan && chan.postMessage(m);
  let t0 = Date.now();
  setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000);
    $(".timer").textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
    $(".clock").textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }, 500);
  pv.addEventListener("click", (e) => {
    const a = e.target.dataset && e.target.dataset.a;
    if (a === "next" || a === "prev") send({ type: a });
    if (a === "reset") t0 = Date.now();
  });
  const go = { next: () => send({ type: "next" }), prev: () => send({ type: "prev" }), jump: (i) => send({ type: "goto", idx: i }) };
  addEventListener("keydown", (e) => onKey(e, go));

  function copy(i) {
    const wrap = document.createElement("div");
    wrap.className = "stagecopy";
    const c = slides[i].cloneNode(true);
    c.classList.add("on");
    c.classList.remove("revealed");
    c.querySelectorAll(".themetext b").forEach((b) => (b.textContent = ""));
    wrap.appendChild(c);
    return wrap;
  }
  function place(frame, i) {
    frame.innerHTML = "";
    const w = copy(i);
    frame.appendChild(w);
    const sc = () => (w.style.transform = `scale(${frame.clientWidth / 1600})`);
    sc(); new ResizeObserver(sc).observe(frame);
  }
  async function refreshLock() {
    const ok = await ensureTheme();
    const f = $(".lock");
    f.classList.toggle("ok", ok); f.classList.toggle("bad", !ok);
    $(".lockmsg").textContent = ok ? "Theme unlocked on this computer ✓ One “next” from the brainstorm shows it." : "Theme is locked. Enter the passphrase:";
    f.querySelector("input").style.display = f.querySelector("button").style.display = ok ? "none" : "";
    return ok;
  }
  $(".lock").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = await unlock($(".lock input").value.trim());
    $(".lock input").value = "";
    await refreshLock();
    if (ok) { send({ type: "unlocked" }); render(cur.idx, cur.step); }
  });

  const cur = { idx: 0, step: 0 };
  function render(i, st) {
    cur.idx = i; cur.step = st;
    $(".count").textContent = `Slide ${i + 1} / ${slides.length}` + (isTheme(i) ? (theme ? " · theme showing" : st ? "" : " · locked: cover (next asks for the passphrase)") : "");
    place($(".now"), i);
    const nw = $(".nextwrap");
    nw.innerHTML = "";
    const ni = steps(i) > st ? i : i + 1;
    if (ni >= slides.length) nw.innerHTML = '<div class="hidden-next">End of deck</div>';
    else if (slides[ni].classList.contains("themeslide")) nw.innerHTML = '<div class="hidden-next">Theme reveal (hidden)</div>';
    else { const f = document.createElement("div"); f.className = "frame"; nw.appendChild(f); place(f, ni); }
    let n = NOTES[i] || "";
    if (slides[i].classList.contains("themeslide") && theme) n += "\n\n" + theme.notes;
    $(".notes").textContent = n;
  }
  if (chan) chan.onmessage = ({ data }) => { if (data.type === "state") render(data.idx, data.step); };
  refreshLock().then(() => {
    render(0, 0);
    if (chan) send({ type: "hello" });
    else $(".notes").textContent = "This browser can't link windows (no BroadcastChannel). Use Chrome, Edge or Firefox.";
  });
})();
