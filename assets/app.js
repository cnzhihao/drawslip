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
  const packTools = $("pack-tools");
  const exportCardsBtn = $("export-cards");
  const exportCsvBtn = $("export-csv");
  const copyMessagesBtn = $("copy-messages");
  const buyPackBtn = $("buy-pack");
  const packStatus = $("pack-status");

  // Dodo Payments static link (live product imported 2026-12-06).
  // Docs: https://docs.dodopayments.com/developer-resources/integration-guide#payment-links
  // Test twin: pdt_0NtVBTPZRCDUgaNW4Lr1C on https://test.checkout.dodopayments.com
  // Fulfillment: CF Worker verifies payment.succeeded webhook → KV → /check
  const PACK_PRODUCT_ID = "pdt_0NtVBiXUHYddArGcWYa6w";
  const PACK_CHECKOUT_HOST = "https://checkout.dodopayments.com";
  const PACK_STORAGE_KEY = "drawslip_pack_v1";
  const PACK_API_BASE = "https://drawslip-pack.zhcnzhihao.workers.dev";

  function packPaymentUrl() {
    if (!PACK_PRODUCT_ID) return "";
    const redirect = encodeURIComponent(location.origin + location.pathname + "?pack=1");
    return (
      PACK_CHECKOUT_HOST +
      "/buy/" +
      encodeURIComponent(PACK_PRODUCT_ID) +
      "?quantity=1&redirect_url=" +
      redirect
    );
  }

  let exclusions = [];
  let lastDraw = null;

  function hasPack() {
    try {
      return localStorage.getItem(PACK_STORAGE_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function setPackUnlocked() {
    try {
      localStorage.setItem(PACK_STORAGE_KEY, "1");
    } catch (_) {}
    syncPackUi();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function checkPackPayment(paymentId) {
    if (!PACK_API_BASE || !paymentId) return false;
    const url = PACK_API_BASE.replace(/\/$/, "") + "/check?payment_id=" + encodeURIComponent(paymentId);
    const res = await fetch(url, { method: "GET", credentials: "omit" });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return Boolean(data && data.unlocked);
  }

  /** Poll Worker until webhook has written payment_id into KV (or timeout). */
  async function verifyAndUnlock(paymentId) {
    const attempts = 8;
    const gapMs = 1500;
    showMsg("Confirming Organizer Pack payment…", "ok");
    for (let i = 0; i < attempts; i++) {
      try {
        if (await checkPackPayment(paymentId)) {
          setPackUnlocked();
          history.replaceState(null, "", location.pathname + location.hash);
          showMsg(
            "Organizer Pack unlocked. Draw again for unbranded links, then use Print cards / CSV / chat messages.",
            "ok"
          );
          return true;
        }
      } catch (_) {}
      if (i < attempts - 1) await sleep(gapMs);
    }
    showMsg(
      "Payment received, but unlock is still confirming. Keep this page’s payment_id link and refresh in a minute — do not clear the URL yet.",
      "error"
    );
    return false;
  }

  function syncPackUi() {
    const unlocked = hasPack();
    const ready = unlocked && lastDraw && lastDraw.map;
    if (packStatus) {
      packStatus.textContent = unlocked
        ? "Organizer Pack unlocked — print cards, download CSV, copy chat messages, and unbranded recipient pages are on."
        : "Organizer Pack ($1.99 once): print slips, download CSV, copy chat messages, unbranded pages. Core draw stays free.";
    }
    if (buyPackBtn) {
      buyPackBtn.classList.toggle("hidden", unlocked);
      buyPackBtn.textContent = packPaymentUrl()
        ? "Buy Organizer Pack — $1.99"
        : "Buy Organizer Pack — set Dodo product";
    }
    if (packTools) {
      packTools.classList.toggle("hidden", !ready);
    }
  }

  function packRows() {
    if (!lastDraw || !lastDraw.map) return [];
    return lastDraw.names.map((name) => {
      const giveTo = lastDraw.map[name];
      const url = recipientUrl(name, giveTo, lastDraw.id);
      return { name, giveTo, url };
    });
  }

  function csvEscape(value) {
    const s = String(value == null ? "" : value);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function downloadTextFile(filename, text, mime) {
    const blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 0);
  }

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
    const payloadObj = { v: 1, t: "r", you, giveTo, id };
    if (hasPack()) payloadObj.nb = 1;
    const payload = b64urlEncode(payloadObj);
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
      if (exportPackBtn) exportPackBtn.classList.add("hidden");
      syncPackUi();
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
    syncPackUi();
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
    const debrand = !!data.nb;
    const topbar = document.querySelector(".topbar");
    const footer = document.querySelector(".site-footer");
    if (topbar) topbar.classList.toggle("hidden", debrand);
    if (footer) footer.classList.toggle("hidden", debrand);
    const brand = $("r-brand");
    if (brand) brand.classList.toggle("hidden", debrand);
  }

  function exportPrintCards() {
    if (!hasPack()) return;
    const rows = packRows();
    if (!rows.length) return;
    const cards = rows
      .map((row) => {
        return (
          `<article class="card">` +
          `<p class="label">Private slip for</p>` +
          `<h2>${escapeHtml(row.name)}</h2>` +
          `<p class="hint">Scan or open your link. Only you should open this.</p>` +
          `<img class="qr" data-qr="${escapeHtml(row.url)}" alt="QR for ${escapeHtml(row.name)}" width="128" height="128" />` +
          `<p class="url">${escapeHtml(row.url)}</p>` +
          `</article>`
        );
      })
      .join("");
    const html =
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Drawslip printable cards</title>` +
      `<style>` +
      `*{box-sizing:border-box}body{font:14px/1.45 Georgia,serif;margin:0;padding:16px;color:#1a1a1a}` +
      `h1{font-size:18px;margin:0 0 8px} .lede{color:#555;margin:0 0 16px}` +
      `.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}` +
      `.card{border:1px solid #bbb;border-radius:12px;padding:14px;break-inside:avoid;page-break-inside:avoid;min-height:240px}` +
      `.label{text-transform:uppercase;letter-spacing:.06em;font-size:11px;color:#666;margin:0 0 4px}` +
      `h2{font-size:22px;margin:0 0 8px} .hint{margin:0 0 10px;color:#444}` +
      `.qr{display:block;width:128px;height:128px;margin:0 0 10px;background:#f3f3f3}` +
      `.url{font:12px/1.35 ui-monospace,Menlo,monospace;word-break:break-all;margin:0}` +
      `@media print{body{padding:0}.lede{display:none}.grid{gap:10px}.card{border-color:#999}}` +
      `</style></head><body>` +
      `<h1>Printable private slips</h1>` +
      `<p class="lede">Cut or fold each card. Give each person only their own slip.</p>` +
      `<div class="grid">${cards}</div>` +
      `<script src="https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js"><\/script>` +
      `<script>` +
      `(async function(){` +
      `var imgs=[].slice.call(document.querySelectorAll("[data-qr]"));` +
      `if(window.QRCode){await Promise.all(imgs.map(function(img){` +
      `return QRCode.toDataURL(img.getAttribute("data-qr"),{width:128,margin:1,errorCorrectionLevel:"M"})` +
      `.then(function(url){img.src=url;});}));}` +
      `window.print();` +
      `})();` +
      `<\/script></body></html>`;
    const w = window.open("", "_blank");
    if (!w) {
      showMsg("Allow pop-ups to print cards.", "error");
      return;
    }
    w.document.write(html);
    w.document.close();
  }

  function exportCsv() {
    if (!hasPack()) return;
    const rows = packRows();
    if (!rows.length) return;
    const ok = window.confirm(
      "Download a CSV with every name, who they buy for, and their private link?\n\nOnly keep this file if the organizer should see the full draw."
    );
    if (!ok) return;
    const lines = ["name,buys_for,private_link"].concat(
      rows.map((r) => [r.name, r.giveTo, r.url].map(csvEscape).join(","))
    );
    downloadTextFile("drawslip-organizer.csv", lines.join("\n") + "\n", "text/csv;charset=utf-8");
    showMsg("CSV downloaded. Keep it private — it includes every match.", "ok");
  }

  async function copyChatMessages() {
    if (!hasPack()) return;
    const rows = packRows();
    if (!rows.length) return;
    const text = rows
      .map(
        (r) =>
          "Hi " + r.name + " — open your private Secret Santa slip (only you):\n" + r.url
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      if (copyMessagesBtn) {
        copyMessagesBtn.textContent = "Copied messages";
        setTimeout(() => (copyMessagesBtn.textContent = "Copy chat messages"), 1200);
      }
      showMsg("Chat messages copied. Paste one block at a time into WhatsApp, Slack, or SMS.", "ok");
    } catch (_) {
      showMsg("Could not copy. Allow clipboard access and try again.", "error");
    }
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

  if (exportCardsBtn) {
    exportCardsBtn.addEventListener("click", () => exportPrintCards());
  }
  if (exportCsvBtn) {
    exportCsvBtn.addEventListener("click", () => exportCsv());
  }
  if (copyMessagesBtn) {
    copyMessagesBtn.addEventListener("click", () => {
      copyChatMessages();
    });
  }

  if (buyPackBtn) {
    buyPackBtn.addEventListener("click", () => {
      const url = packPaymentUrl();
      if (!url) {
        showMsg(
          "Dodo product not set yet. Create a $1.99 one-time product in Dodo Payments, then paste its pdt_ id into PACK_PRODUCT_ID in assets/app.js.",
          "error"
        );
        return;
      }
      location.href = url;
    });
  }

  // Return URL is a UI hint only. Unlock only after Worker /check confirms webhook wrote KV.
  (async () => {
    try {
      const params = new URLSearchParams(location.search);
      const paymentId = (params.get("payment_id") || "").trim();
      if (paymentId && /^pay_[A-Za-z0-9_-]+$/.test(paymentId)) {
        await verifyAndUnlock(paymentId);
      }
    } catch (_) {}
  })();

  refreshExclusionSelects();
  syncPackUi();
  window.addEventListener("hashchange", () => bootFromHash({ allowStorage: false }));
  bootFromHash({ allowStorage: true });
})();
