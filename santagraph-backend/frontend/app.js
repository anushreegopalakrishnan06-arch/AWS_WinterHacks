(() => {
  const cloud = window.cloud && window.cloud.api ? window.cloud : null;
  const apiUrl = cloud ? cloud.api : "/api";
  const storageKey = "santagraph_saved_exchanges";
  const state = {
    demoUser: sessionStorage.getItem("santagraph_demo") || "maya",
    accessToken: sessionStorage.getItem("santagraph_token") || "",
    current: null,
    lastToken: "",
    recipient: null,
  };

  const encoder = new TextEncoder();
  const el = (id) => document.getElementById(id);
  const node = (tag, attrs = {}, text = "") => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    if (text) n.textContent = text;
    return n;
  };

  function showMsg(kind, text) {
    const box = el("messages");
    box.innerHTML = "";
    if (!text) return;
    box.appendChild(node("div", { class: kind, role: kind === "error" ? "alert" : "status" }, text));
  }

  function getSaved() {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "[]");
    } catch {
      return [];
    }
  }

  function saveExchange(id, title) {
    const list = getSaved().filter((x) => x.id !== id);
    list.unshift({ id, title });
    localStorage.setItem(storageKey, JSON.stringify(list.slice(0, 20)));
    renderSaved();
  }

  function removeSaved(id) {
    localStorage.setItem(storageKey, JSON.stringify(getSaved().filter((x) => x.id !== id)));
    renderSaved();
  }

  function renderSaved() {
    const container = el("savedList");
    container.innerHTML = "";
    const list = getSaved();
    if (!list.length) {
      container.appendChild(node("p", { class: "muted" }, "No saved exchanges yet on this browser."));
      return;
    }
    for (const item of list) {
      const row = node("div", { class: "list-item" });
      row.appendChild(node("span", {}, `🎁 ${item.title} (${item.id.slice(0, 8)}…)`));
      const actions = node("div");
      actions.appendChild(
        node("button", { type: "button", class: "secondary", onclick: () => loadGroup(item.id) }, "Open"),
      );
      row.appendChild(actions);
      container.appendChild(row);
    }
  }

  async function sha256Base64Url(input) {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
  }

  function randomString() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function startCloudSignIn() {
    const verifier = randomString();
    const oauthState = randomString();
    const challenge = await sha256Base64Url(verifier);
    sessionStorage.setItem("santagraph_pkce", verifier);
    sessionStorage.setItem("santagraph_state", oauthState);
    const redirect = window.location.origin + "/";
    const url =
      `${cloud.domain}/oauth2/authorize?response_type=code&client_id=${encodeURIComponent(cloud.client)}` +
      `&redirect_uri=${encodeURIComponent(redirect)}&scope=openid+email` +
      `&state=${encodeURIComponent(oauthState)}` +
      `&code_challenge_method=S256&code_challenge=${encodeURIComponent(challenge)}`;
    window.location.href = url;
  }

  async function handleCloudCallback() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    if (!code || !cloud) return;
    const returnedState = params.get("state");
    const expectedState = sessionStorage.getItem("santagraph_state");
    const verifier = sessionStorage.getItem("santagraph_pkce");
    sessionStorage.removeItem("santagraph_state");
    sessionStorage.removeItem("santagraph_pkce");
    if (!verifier || !expectedState || returnedState !== expectedState) {
      window.history.replaceState({}, "", "/");
      showMsg("error", "Sign-in state verification failed. Please try signing in again.");
      return;
    }
    const redirect = window.location.origin + "/";
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: cloud.client,
      code,
      redirect_uri: redirect,
      code_verifier: verifier,
    });
    const res = await fetch(`${cloud.domain}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = await res.json();
    if (res.ok && data.access_token) {
      state.accessToken = data.access_token;
      sessionStorage.setItem("santagraph_token", data.access_token);
      window.history.replaceState({}, "", "/");
    } else {
      window.history.replaceState({}, "", "/");
      showMsg("error", "Cognito sign-in failed. Please try again.");
    }
  }

  async function api(op, payload = {}) {
    const headers = { "Content-Type": "application/json" };
    if (cloud) {
      if (!state.accessToken) throw new Error("Please sign in with Cognito first.");
      headers.Authorization = "Bearer " + state.accessToken;
    } else {
      headers["X-Demo"] = state.demoUser;
    }
    const res = await fetch(apiUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({ op, ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function handleError(err) {
    if (err && err.status === 409 && state.current) {
      try {
        const refreshed = await api("get", { id: state.current.id });
        state.current = refreshed;
        if (refreshed.changed || refreshed.state !== "DRAWN") {
          state.recipient = null;
        }
        renderGroup();
        showMsg("warn-box", `${err.message} Loaded latest revision (${refreshed.revision}) — review and retry.`);
        return;
      } catch {
        // Fall through to normal error message.
      }
    }
    showMsg("error", err.message || String(err));
  }

  async function loadGroup(id) {
    try {
      const view = await api("get", { id });
      state.current = view;
      state.recipient = null;
      saveExchange(view.id, view.title);
      showMsg("", "");
      renderGroup();
    } catch (e) {
      showMsg("error", e.message);
    }
  }

  function renderGroup() {
    const g = state.current;
    const container = el("groupView");
    if (!g) {
      container.classList.add("hidden");
      el("homeView").classList.remove("hidden");
      return;
    }
    el("homeView").classList.add("hidden");
    container.classList.remove("hidden");
    container.innerHTML = "";

    const card = node("div", { class: "card" });
    const top = node("div", { class: "toolbar" });
    top.appendChild(
      node("button", {
        type: "button",
        class: "secondary",
        onclick: () => {
          state.current = null;
          state.lastToken = "";
          state.recipient = null;
          showMsg("", "");
          renderGroup();
        },
      }, "← Exchanges"),
    );
    top.appendChild(
      node("button", { type: "button", class: "secondary", onclick: () => loadGroup(g.id) }, "↻ Refresh"),
    );
    card.appendChild(top);

    card.appendChild(node("h2", { style: "margin-top:12px" }, `🎁 ${g.title}`));
    card.appendChild(node("p", { class: "muted" }, `Budget: INR ${g.budget} · ${g.members.length} members · Rev ${g.revision}`));

    const badges = node("div");
    badges.appendChild(node("span", { class: `pill ${g.state === "PAUSED" ? "alert" : ""}` }, g.state));
    if (g.host) badges.appendChild(node("span", { class: "pill" }, "🎅 Organizer"));
    if (g.purchased) badges.appendChild(node("span", { class: "pill warn" }, "🎁 Gift locked"));
    card.appendChild(badges);

    if (g.state === "PAUSED") {
      card.appendChild(
        node(
          "div",
          { class: "warn-box" },
          "⏸️ Exchange paused after a withdrawal because no valid matching exists right now. " +
            "The organizer must adjust exclusions (or affected buyers must release orphaned purchase locks) and draw again.",
        ),
      );
    }

    if (g.changed) {
      card.appendChild(
        node("div", { class: "warn-box" }, "⚠️ Your recipient changed since your last reveal! Reveal again before buying a gift."),
      );
    }

    if (state.lastToken && g.host && g.state === "OPEN") {
      const box = node("div", { style: "margin:12px 0" });
      box.appendChild(node("p", { class: "muted" }, "Store this Exchange ID & share token privately (only shown right after create/rotate):"));
      const secretText = `ID: ${g.id}\nToken: ${state.lastToken}`;
      box.appendChild(node("div", { class: "secret-box" }, secretText));
      const copyBtn = node("button", {
        type: "button",
        class: "pine",
        style: "margin-top:6px",
        onclick: async () => {
          try {
            await navigator.clipboard.writeText(secretText);
            copyBtn.textContent = "✓ Copied!";
            setTimeout(() => (copyBtn.textContent = "Copy ID & Token"), 2000);
          } catch {
            showMsg("error", "Could not copy automatically — select the text above manually.");
          }
        },
      }, "Copy ID & Token");
      box.appendChild(copyBtn);
      card.appendChild(box);
    }

    // Reveal & Purchase section
    if (g.state === "DRAWN") {
      const revealBox = node("div", { style: "margin-top:14px" });
      revealBox.appendChild(
        node("button", {
          type: "button",
          onclick: async () => {
            try {
              const res = await api("reveal", { id: g.id, revision: g.revision });
              state.current = res;
              state.recipient = res.recipient;
              showMsg("", "");
              renderGroup();
            } catch (e) {
              await handleError(e);
            }
          },
        }, state.recipient ? "↻ Refresh match" : "🎅 Reveal my recipient"),
      );
      if (state.recipient) {
        const mCard = node("div", { class: "match-box" });
        mCard.appendChild(node("strong", {}, `🎅 You drew: ${state.recipient.name}`));
        mCard.appendChild(node("p", {}, state.recipient.wish ? `🎁 Wishlist: ${state.recipient.wish}` : "(No wishlist written yet)"));
        revealBox.appendChild(mCard);
      }
      card.appendChild(revealBox);
    }

    if (g.state === "DRAWN" || g.purchased) {
      const lockBtn = node("button", {
        type: "button",
        class: g.purchased ? "secondary" : "gold",
        style: "margin-top:10px",
        onclick: async () => {
          try {
            const res = await api("purchase", { id: g.id, revision: g.revision, purchased: !g.purchased });
            state.current = res;
            showMsg("ok", res.purchased ? "🎁 Purchase lock enabled." : "Purchase lock released.");
            renderGroup();
          } catch (e) {
            await handleError(e);
          }
        },
      }, g.purchased ? "🔓 Release purchase lock" : "🎁 Mark gift purchased");
      card.appendChild(lockBtn);
    }

    if (g.emailAvailable) {
      card.appendChild(
        node("button", {
          type: "button",
          class: "secondary",
          style: "margin-top:10px",
          onclick: async () => {
            try {
              const res = await api("notify", { id: g.id, revision: g.revision, enabled: !g.notify });
              state.current = res;
              showMsg("ok", res.notify ? "Email change alerts enabled." : "Email change alerts disabled.");
              renderGroup();
            } catch (e) {
              await handleError(e);
            }
          },
        }, g.notify ? "Disable email alerts" : "Enable email alerts"),
      );
    }

    // Wishlist form with live UTF-8 byte counter
    const wishForm = node("form", {
      style: "margin-top:16px",
      onsubmit: async (ev) => {
        ev.preventDefault();
        const bytes = encoder.encode(wishInput.value).length;
        if (bytes > 600) {
          return showMsg("error", `Wishlist is ${bytes} UTF-8 bytes (max 600 bytes).`);
        }
        try {
          const res = await api("wish", { id: g.id, revision: g.revision, wish: wishInput.value });
          state.current = res;
          showMsg("ok", "🎄 Wishlist saved.");
          renderGroup();
        } catch (e) {
          await handleError(e);
        }
      },
    });
    const wishLabel = node("label", {}, "Your private wishlist (max 600 UTF-8 bytes)");
    const wishInput = node("textarea", { rows: "3" });
    wishInput.value = g.wish || "";
    const byteCounter = node("div", { class: "muted" });
    const updateBytes = () => {
      const len = encoder.encode(wishInput.value).length;
      byteCounter.textContent = `${len} / 600 UTF-8 bytes`;
      byteCounter.className = len > 600 ? "muted byte-over" : "muted";
    };
    wishInput.addEventListener("input", updateBytes);
    updateBytes();
    wishLabel.appendChild(wishInput);
    wishForm.appendChild(wishLabel);
    wishForm.appendChild(byteCounter);
    wishForm.appendChild(node("button", { type: "submit", class: "pine", style: "margin-top:6px" }, "Save wishlist"));
    card.appendChild(wishForm);

    // Members
    card.appendChild(node("h3", { style: "margin-top:18px" }, "Members"));
    for (const m of g.members) {
      const item = node("div", { class: "list-item" });
      item.appendChild(node("span", {}, `🎄 ${m.name}${m.key === g.me ? " (you)" : ""}`));
      card.appendChild(item);
    }

    // Host controls
    if (g.host) {
      const hostBox = node("div", { style: "margin-top:18px;border-top:1px dashed var(--border);padding-top:14px" });
      hostBox.appendChild(node("h3", {}, "🎅 Organizer controls"));
      if (g.state === "OPEN") {
        hostBox.appendChild(
          node("button", {
            type: "button",
            class: "secondary",
            onclick: async () => {
              try {
                const res = await api("invite", { id: g.id, revision: g.revision });
                state.current = res;
                state.lastToken = res.token || "";
                showMsg("ok", "Invite token rotated.");
                renderGroup();
              } catch (e) {
                await handleError(e);
              }
            },
          }, "↻ Rotate invite token"),
        );
      }

      if (g.state !== "DRAWN" && g.members.length >= 2) {
        const giverSel = node("select");
        const recvSel = node("select");
        for (const m of g.members) {
          giverSel.appendChild(node("option", { value: m.key }, m.name));
          recvSel.appendChild(node("option", { value: m.key }, m.name));
        }
        recvSel.selectedIndex = 1;

        const rulesBox = node("div", { class: "row", style: "margin-top:10px" });
        const gl = node("label", {}, "Giver");
        gl.appendChild(giverSel);
        const rl = node("label", {}, "Cannot give to");
        rl.appendChild(recvSel);
        rulesBox.appendChild(gl);
        rulesBox.appendChild(rl);
        rulesBox.appendChild(
          node("button", {
            type: "button",
            class: "secondary",
            onclick: async () => {
              if (giverSel.value === recvSel.value) {
                return showMsg("error", "Pick two different members.");
              }
              const nextRules = [...(g.rules || []), [giverSel.value, recvSel.value]];
              try {
                state.current = await api("rules", { id: g.id, revision: g.revision, rules: nextRules });
                showMsg("ok", "Exclusion added.");
                renderGroup();
              } catch (e) {
                await handleError(e);
              }
            },
          }, "+ Add exclusion"),
        );
        hostBox.appendChild(rulesBox);

        if ((g.rules || []).length) {
          for (const [idx, pair] of g.rules.entries()) {
            const nameOf = (key) => g.members.find((m) => m.key === key)?.name || key;
            const rRow = node("div", { class: "list-item" });
            rRow.appendChild(node("span", {}, `${nameOf(pair[0])} → ${nameOf(pair[1])}`));
            rRow.appendChild(
              node("button", {
                type: "button",
                class: "danger",
                onclick: async () => {
                  const nextRules = g.rules.filter((_, i) => i !== idx);
                  try {
                    state.current = await api("rules", { id: g.id, revision: g.revision, rules: nextRules });
                    renderGroup();
                  } catch (e) {
                    await handleError(e);
                  }
                },
              }, "Remove"),
            );
            hostBox.appendChild(rRow);
          }
        }

        hostBox.appendChild(
          node("button", {
            type: "button",
            style: "margin-top:10px",
            onclick: async () => {
              try {
                state.current = await api("draw", { id: g.id, revision: g.revision });
                state.lastToken = "";
                showMsg("ok", "🎅 Names drawn with minimum-change Hungarian matching!");
                renderGroup();
              } catch (e) {
                await handleError(e);
              }
            },
          }, "🎄 Draw names"),
        );
      }
      card.appendChild(hostBox);
    } else {
      const leaveBox = node("div", { style: "margin-top:18px;border-top:1px dashed var(--border);padding-top:12px" });
      leaveBox.appendChild(
        node("button", {
          type: "button",
          class: "danger",
          onclick: async () => {
            if (!confirm("Leave this exchange? Remaining matches will be repaired automatically.")) return;
            try {
              await api("leave", { id: g.id, revision: g.revision });
              removeSaved(g.id);
              state.current = null;
              state.recipient = null;
              showMsg("ok", "You left the exchange.");
              renderGroup();
            } catch (e) {
              await handleError(e);
            }
          },
        }, "Leave exchange"),
      );
      card.appendChild(leaveBox);
    }

    container.appendChild(card);
  }

  async function init() {
    if (cloud) {
      el("modeBanner").textContent = "Connected to AWS SAM backend (Cognito PKCE + HTTP API + DynamoDB)";
      el("cloudAuth").classList.remove("hidden");
      await handleCloudCallback();
      const updateCloudUI = () => {
        const signedIn = Boolean(state.accessToken);
        el("cloudStatus").textContent = signedIn ? "🔒 Signed in with Cognito" : "Not signed in";
        el("signInBtn").classList.toggle("hidden", signedIn);
        el("signOutBtn").classList.toggle("hidden", !signedIn);
      };
      el("signInBtn").addEventListener("click", startCloudSignIn);
      el("signOutBtn").addEventListener("click", () => {
        state.accessToken = "";
        sessionStorage.removeItem("santagraph_token");
        updateCloudUI();
        window.location.href = `${cloud.domain}/logout?client_id=${encodeURIComponent(cloud.client)}&logout_uri=${encodeURIComponent(window.location.origin + "/")}`;
      });
      updateCloudUI();
    } else {
      el("modeBanner").textContent = "Local SQLite simulator (X-Demo identity) — fictional data only";
      el("localAuth").classList.remove("hidden");
      el("demoUser").value = state.demoUser;
      el("saveDemoUser").addEventListener("click", () => {
        const val = el("demoUser").value.trim();
        if (!/^[a-zA-Z0-9-]{1,64}$/.test(val)) {
          return showMsg("error", "Identity must be 1–64 letters, digits, or hyphens.");
        }
        state.demoUser = val;
        sessionStorage.setItem("santagraph_demo", val);
        showMsg("ok", `Switched local identity to "${val}".`);
        if (state.current) loadGroup(state.current.id);
      });
    }

    el("clearSavedBtn").addEventListener("click", () => {
      localStorage.removeItem(storageKey);
      renderSaved();
    });

    el("createForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.currentTarget);
      try {
        const res = await api("create", {
          title: String(f.get("title")).trim(),
          name: String(f.get("name")).trim(),
          budget: Number(f.get("budget")),
        });
        state.current = res;
        state.lastToken = res.token || "";
        state.recipient = null;
        saveExchange(res.id, res.title);
        showMsg("ok", "Exchange created! Share the Exchange ID & Token privately.");
        renderGroup();
      } catch (e) {
        showMsg("error", e.message);
      }
    });

    el("joinForm").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.currentTarget);
      try {
        const res = await api("join", {
          id: String(f.get("id")).trim(),
          token: String(f.get("token")).trim(),
          name: String(f.get("name")).trim(),
        });
        state.current = res;
        state.lastToken = "";
        state.recipient = null;
        saveExchange(res.id, res.title);
        showMsg("ok", "Joined exchange!");
        renderGroup();
      } catch (e) {
        showMsg("error", e.message);
      }
    });

    renderSaved();
  }

  init();
})();
