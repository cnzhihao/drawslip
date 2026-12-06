(function () {
  const $ = (id) => document.getElementById(id);
  const namesEl = $("names");
  if (!namesEl) return;

  const exA = $("ex-a");
  const exB = $("ex-b");
  const exclusionList = $("exclusion-list");
  const setupMsg = $("setup-msg");
  const resultList = $("result-list");
  const resultEmpty = $("result-empty");
  const copyAllBtn = $("copy-all");
  const saveOrgBtn = $("save-organizer");

  let exclusions = [];
  let lastDraw = null;

  function showMsg(text, type) {
    setupMsg.textContent = text;
    setupMsg.className = "msg show " + type;
  }
  function clearMsg() {
    setupMsg.className = "msg";
    setupMsg.textContent = "";
  }

  function parseNames(raw) {
    const seen = new Set();
    const out = [];
    String(raw || "")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((name) => {
        const key = name.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(name);
        }
      });
    return out;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, "&#39;");
  }

  function refreshExclusionSelects() {
    const names = parseNames(namesEl.value);
    const opts = names
      .map((n) => `<option value="${escapeAttr(n)}">${escapeHtml(n)}</option>`)
      .join("");
    exA.innerHTML = opts;
    exB.innerHTML = opts;
    if (names.length >= 2) exB.selectedIndex = 1;
  }

  function renderExclusions() {
    exclusionList.innerHTML = exclusions
      .map(
        (e, i) =>
          `<li>${escapeHtml(e.a)} ≠ ${escapeHtml(e.b)} <button type="button" data-i="${i}" aria-label="Remove">×</button></li>`
      )
      .join("");
  }

  function b64urlEncode(obj) {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let bin = "";
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function b64urlDecode(str) {
    const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + pad;
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function exclusionKey(a, b) {
    return a.toLowerCase() + "||" + b.toLowerCase();
  }

  function buildExclusionSet(list) {
    const set = new Set();
    list.forEach((e) => {
      set.add(exclusionKey(e.a, e.b));
      set.add(exclusionKey(e.b, e.a));
    });
    return set;
  }

  function drawAssignments(names, exclusionPairs) {
    const n = names.length;
    const blocked = buildExclusionSet(exclusionPairs);
    for (let attempt = 0; attempt < 8000; attempt++) {
      const recipients = names.slice();
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = recipients[i];
        recipients[i] = recipients[j];
        recipients[j] = tmp;
      }
      let ok = true;
      for (let i = 0; i < n; i++) {
        if (recipients[i] === names[i]) {
          ok = false;
          break;
        }
        if (blocked.has(exclusionKey(names[i], recipients[i]))) {
          ok = false;
          break;
        }
      }
      if (ok) {
        const map = {};
        names.forEach((g, i) => {
          map[g] = recipients[i];
        });
        return map;
      }
    }
    return null;
  }

  function recipientUrl(you, giveTo, id) {
    const payload = b64urlEncode({ v: 1, t: "r", you, giveTo, id });
    return location.origin + location.pathname + "#r=" + payload;
  }

  function organizerUrl(state) {
    const payload = b64urlEncode({
      v: 1,
      t: "o",
      id: state.id,
      names: state.names,
      exclusions: state.exclusions,
      map: state.map,
    });
    return location.origin + location.pathname + "#o=" + payload;
  }

  function renderResults(state) {
    lastDraw = state;
    resultList.innerHTML = "";
    if (!state || !state.map) {
      resultEmpty.classList.remove("hidden");
      copyAllBtn.classList.add("hidden");
      saveOrgBtn.classList.add("hidden");
      return;
    }
    resultEmpty.classList.add("hidden");
    copyAllBtn.classList.remove("hidden");
    saveOrgBtn.classList.remove("hidden");
    state.names.forEach((name) => {
      const giveTo = state.map[name];
      const url = recipientUrl(name, giveTo, state.id);
      const li = document.createElement("li");
      li.innerHTML =
        `<div><div class="who">${escapeHtml(name)}</div>` +
        `<div class="meta">opens only their match</div></div>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-ghost btn-small";
      btn.textContent = "Copy link";
      btn.addEventListener("click", async () => {
        await navigator.clipboard.writeText(url);
        btn.textContent = "Copied";
        setTimeout(() => (btn.textContent = "Copy link"), 1200);
      });
      li.appendChild(btn);
      resultList.appendChild(li);
    });
    try {
      localStorage.setItem("drawslip_last", JSON.stringify(state));
    } catch (_) {}
  }

  function showOrganizerView() {
    ["organizer-hero", "organizer-app", "how", "faq", "content"].forEach((id) => {
      const el = $(id);
      if (el) el.classList.remove("hidden");
    });
    $("recipient-view").classList.add("hidden");
  }

  function showRecipient(data) {
    ["organizer-hero", "organizer-app", "how", "faq", "content"].forEach((id) => {
      const el = $(id);
      if (el) el.classList.add("hidden");
    });
    $("recipient-view").classList.remove("hidden");
    $("r-you").textContent = data.you;
    $("r-gift").textContent = data.giveTo;
  }

  function restoreOrganizer(data) {
    showOrganizerView();
    namesEl.value = (data.names || []).join("\n");
    exclusions = Array.isArray(data.exclusions) ? data.exclusions.slice() : [];
    refreshExclusionSelects();
    renderExclusions();
    renderResults({
      id: data.id || cryptoRandomId(),
      names: data.names || [],
      exclusions,
      map: data.map || null,
    });
    showMsg("Organizer view restored from link.", "ok");
  }

  function cryptoRandomId() {
    if (window.crypto && crypto.getRandomValues) {
      const a = new Uint8Array(8);
      crypto.getRandomValues(a);
      return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    return String(Date.now());
  }

  function bootFromHash(options) {
    const allowStorage = !options || options.allowStorage !== false;
    const hash = location.hash || "";
    if (hash.startsWith("#r=")) {
      try {
        const data = b64urlDecode(hash.slice(3));
        if (data && data.t === "r" && data.you && data.giveTo) {
          showRecipient(data);
          return true;
        }
      } catch (_) {
        showOrganizerView();
        showMsg("This personal link looks broken.", "error");
      }
      return false;
    }
    if (hash.startsWith("#o=")) {
      try {
        const data = b64urlDecode(hash.slice(3));
        if (data && data.t === "o" && data.map) {
          restoreOrganizer(data);
          return true;
        }
      } catch (_) {
        showOrganizerView();
        showMsg("This organizer link looks broken.", "error");
      }
      return false;
    }
    showOrganizerView();
    if (allowStorage) {
      try {
        const raw = localStorage.getItem("drawslip_last");
        if (raw) {
          const data = JSON.parse(raw);
          if (data && data.map) restoreOrganizer(data);
        }
      } catch (_) {}
    }
    return false;
  }

  namesEl.addEventListener("input", () => {
    refreshExclusionSelects();
    clearMsg();
  });

  $("add-exclusion").addEventListener("click", () => {
    const a = exA.value;
    const b = exB.value;
    if (!a || !b) return;
    if (a === b) {
      showMsg("Pick two different people.", "error");
      return;
    }
    const exists = exclusions.some(
      (e) => (e.a === a && e.b === b) || (e.a === b && e.b === a)
    );
    if (exists) {
      showMsg("That exclusion is already listed.", "error");
      return;
    }
    exclusions.push({ a, b });
    renderExclusions();
    clearMsg();
  });

  exclusionList.addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-i]");
    if (!btn) return;
    exclusions.splice(Number(btn.dataset.i), 1);
    renderExclusions();
  });

  $("draw-btn").addEventListener("click", () => {
    const names = parseNames(namesEl.value);
    if (names.length < 3) {
      showMsg("Add at least 3 unique names.", "error");
      return;
    }
    if (names.length > 100) {
      showMsg("This free draw supports up to 100 people.", "error");
      return;
    }
    const validEx = exclusions.filter(
      (e) => names.includes(e.a) && names.includes(e.b)
    );
    exclusions = validEx;
    renderExclusions();
    const map = drawAssignments(names, validEx);
    if (!map) {
      showMsg(
        "Could not find a valid draw with these exclusions. Remove a rule and try again.",
        "error"
      );
      renderResults(null);
      return;
    }
    const state = {
      id: cryptoRandomId(),
      names,
      exclusions: validEx,
      map,
    };
    renderResults(state);
    history.replaceState(
      null,
      "",
      "#o=" +
        b64urlEncode({
          v: 1,
          t: "o",
          id: state.id,
          names: state.names,
          exclusions: state.exclusions,
          map: state.map,
        })
    );
    showMsg("Draw complete. Copy a private link for each person.", "ok");
  });

  $("reset-btn").addEventListener("click", () => {
    namesEl.value = "";
    exclusions = [];
    renderExclusions();
    refreshExclusionSelects();
    renderResults(null);
    clearMsg();
    history.replaceState(null, "", location.pathname);
    try {
      localStorage.removeItem("drawslip_last");
    } catch (_) {}
  });

  copyAllBtn.addEventListener("click", async () => {
    if (!lastDraw) return;
    const lines = lastDraw.names.map(
      (name) => name + ": " + recipientUrl(name, lastDraw.map[name], lastDraw.id)
    );
    await navigator.clipboard.writeText(lines.join("\n"));
    copyAllBtn.textContent = "Copied all";
    setTimeout(() => (copyAllBtn.textContent = "Copy all links"), 1200);
  });

  saveOrgBtn.addEventListener("click", async () => {
    if (!lastDraw) return;
    await navigator.clipboard.writeText(organizerUrl(lastDraw));
    saveOrgBtn.textContent = "Copied";
    setTimeout(() => (saveOrgBtn.textContent = "Copy organizer restore link"), 1200);
  });

  refreshExclusionSelects();
  window.addEventListener("hashchange", () => bootFromHash({ allowStorage: false }));
  bootFromHash({ allowStorage: true });
})();
