import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Amplify } from "aws-amplify";
import {
  signUp,
  signIn,
  signOut,
  confirmSignUp,
  fetchAuthSession,
} from "aws-amplify/auth";
import "./style.css";
import { warnings, type Budget } from "./budget";

const env = import.meta.env;
const configured = Boolean(env.VITE_POOL_ID && env.VITE_CLIENT_ID && env.VITE_API);
const isLocalDemo = env.VITE_POOL_ID === "demo";

if (configured) {
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: env.VITE_POOL_ID,
        userPoolClientId: env.VITE_CLIENT_ID,
      },
    },
  });
}

type Friend = { name: string; id: string; budget: Budget; filled: boolean };
type GroupSummary = { id: string; name: string };
type Group = {
  id: string;
  name: string;
  budget: Budget;
  count: number;
  active: boolean;
  host?: boolean;
  drawn: boolean;
  opened: boolean;
  revealAt: number;
  version: number;
  hasRevealed?: boolean;
  matchChanged?: boolean;
  purchased?: boolean;
  myWishlist?: string[];
  code?: string;
  roster?: Friend[];
  blocked?: [string, string][];
  seen?: number;
  redraws?: number;
};
type Match = { name: string; wishlist: string[] };

const amount = (b: Budget) => `${b.currency} ${b.min}–${b.max}`;
const gobbo = (
  <img className="gobbo" src="/gobbo.svg" alt="Gobbo the Christmas goblin" />
);

function defaultRevealLocal(minutesAhead = 5) {
  const d = new Date(Date.now() + minutesAhead * 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function formatCountdown(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor(seconds / 3600) % 24;
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  return `${d ? d + "d " : ""}${h}h ${m}m ${s}s`;
}

function parseWishlist(raw: string) {
  return raw
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
}

async function request<T>(op: string, data: object = {}): Promise<T> {
  const token = (await fetchAuthSession()).tokens?.accessToken;
  if (!token) throw Error("Please sign in again");
  const r = await fetch(env.VITE_API, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op, ...data }),
  });
  const text = await r.text();
  let result: { error?: string } & Record<string, unknown> = {};
  if (text) {
    try {
      result = JSON.parse(text);
    } catch {
      throw Error(`Unexpected server response (${r.status}).`);
    }
  }
  if (!r.ok) throw Error(result.error || `Request failed (${r.status}).`);
  return result as T;
}

function App() {
  const [mode, setMode] = useState<"Sign in" | "Sign up" | "Verify email" | "Home">("Sign in");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (configured) {
      fetchAuthSession()
        .then((s) => {
          if (s.tokens) setMode("Home");
        })
        .catch((e) => setError(String(e)));
    }
  }, []);

  if (!configured) {
    return (
      <section className="card">
        <h2>🎄 Connect your AWS backend</h2>
        <p className="muted">
          Set the Cognito and API Gateway values in <code>.env.local</code> (see{" "}
          <code>.env.example</code>) and restart Vite.
        </p>
        <pre className="code-block">
          {`VITE_POOL_ID=ap-south-1_XXXXXXXXX\nVITE_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx\nVITE_API=https://xxxx.execute-api.ap-south-1.amazonaws.com/exchange`}
        </pre>
        <p className="muted">
          To run locally without AWS credentials using DynamoDB Local, run{" "}
          <code>Start-Demo.cmd</code> on Windows.
        </p>
      </section>
    );
  }

  if (mode === "Home") {
    return (
      <>
        <div className="toolbar" style={{ marginBottom: 8 }}>
          <span className="pill">
            {isLocalDemo ? "🎄 Local Demo Session" : "🔒 Signed in securely"}
          </span>
          <button
            className="secondary"
            onClick={() =>
              signOut()
                .then(() => setMode("Sign in"))
                .catch((e) => setError(String(e)))
            }
          >
            Sign out
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <Home />
      </>
    );
  }

  if (isLocalDemo) {
    const demoRoles = [
      { key: "host", label: "🎅 Enter as Host (Organizer)", host: true },
      { key: "maya", label: "🎁 Enter as Maya", host: false },
      { key: "dev", label: "🎄 Enter as Dev", host: false },
      { key: "sam", label: "⛄ Enter as Sam", host: false },
      { key: "priya", label: "🌟 Enter as Priya", host: false },
    ];
    return (
      <section className="card" style={{ textAlign: "center" }}>
        {gobbo}
        <h2>Pick a profile to explore</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Open different roles in separate browser tabs to test private reveals,
          purchase locks &amp; dropout repairs.
        </p>
        <div className="role-grid">
          {demoRoles.map((role) => (
            <button
              key={role.key}
              type="button"
              className={`role-btn ${role.host ? "host" : "pine"}`}
              onClick={async () => {
                setError("");
                try {
                  const r = await signIn({
                    username: `${role.key}@test.local`,
                    password: "demo",
                  });
                  if (r.isSignedIn) setMode("Home");
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              {role.label}
            </button>
          ))}
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const password = String(new FormData(e.currentTarget).get("secret"));
        const username = email.trim();
        setError("");
        try {
          if (mode === "Sign up") {
            const r = await signUp({
              username,
              password,
              options: { userAttributes: { email: username } },
            });
            setMode(r.isSignUpComplete ? "Sign in" : "Verify email");
          } else if (mode === "Verify email") {
            await confirmSignUp({ username, confirmationCode: password });
            setMode("Sign in");
          } else {
            const r = await signIn({ username, password });
            if (r.isSignedIn) setMode("Home");
            else if (r.nextStep.signInStep === "CONFIRM_SIGN_UP")
              setMode("Verify email");
            else setError(r.nextStep.signInStep);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }}
    >
      <div className="auth-tabs">
        <button
          type="button"
          className={mode === "Sign in" ? "pine" : "secondary"}
          onClick={() => {
            setError("");
            setMode("Sign in");
          }}
        >
          Sign in
        </button>
        <button
          type="button"
          className={mode === "Sign up" ? "pine" : "secondary"}
          onClick={() => {
            setError("");
            setMode("Sign up");
          }}
        >
          Create account
        </button>
      </div>
      <h2>🎅 {mode}</h2>
      <label>
        Email
        <input
          required
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label>
        {mode === "Verify email" ? "Verification code from email" : "Password"}
        <input
          key={mode}
          name="secret"
          required
          autoComplete={
            mode === "Verify email"
              ? "one-time-code"
              : mode === "Sign up"
                ? "new-password"
                : "current-password"
          }
          type={mode === "Verify email" ? "text" : "password"}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button>{mode}</button>
    </form>
  );
}

function Home() {
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [g, setGroup] = useState<Group>();
  const [match, setMatch] = useState<Match>();
  const [blocked, setBlocked] = useState<[string, string][]>([]);
  const [giver, setGiver] = useState("");
  const [receiver, setReceiver] = useState("");
  const [wishDraft, setWishDraft] = useState("");
  const [wishDirty, setWishDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());
  const currentGroupId = useRef<string | undefined>(undefined);
  const busyRef = useRef(false);
  const wishDirtyRef = useRef(false);

  useEffect(() => {
    currentGroupId.current = g?.id;
  }, [g?.id]);

  useEffect(() => {
    busyRef.current = Boolean(busy);
  }, [busy]);

  useEffect(() => {
    wishDirtyRef.current = wishDirty;
  }, [wishDirty]);

  function syncGroup(next: Group, forceWishReset = false) {
    const switchedGroup = next.id !== currentGroupId.current;
    setGroup(next);
    if (next.myWishlist && (switchedGroup || forceWishReset || !wishDirtyRef.current)) {
      setWishDraft(next.myWishlist.join("\n"));
      setWishDirty(false);
    }
    if (next.roster && next.roster.length >= 2) {
      const ids = new Set(next.roster.map((m) => m.id));
      setGiver((prev) => (prev && ids.has(prev) ? prev : next.roster![0].id));
      setReceiver((prev) => (prev && ids.has(prev) ? prev : next.roster![1].id));
    } else {
      setGiver("");
      setReceiver("");
    }
  }

  async function run(op: string, data: object = {}, silent = false) {
    if (!silent) {
      setBusy(op);
      setError("");
      if (op !== "view") setNotice("");
    }
    try {
      if (op === "list") {
        setGroup(undefined);
        setMatch(undefined);
        setWishDirty(false);
        setGroups(await request<GroupSummary[]>("list"));
        setBlocked([]);
      } else if (op === "reveal") {
        const revealed = await request<Match>(op, data);
        setMatch(revealed);
        const { id } = data as { id: string };
        syncGroup(await request<Group>("view", { id }));
      } else if (op === "purchase") {
        const res = await request<{ id: string }>(op, data);
        const refreshed = await request<Group>("view", { id: res.id });
        syncGroup(refreshed);
        setNotice(
          (data as { purchased: boolean }).purchased
            ? "🎁 Gift marked as purchased. Your match is locked against dropout reassignment."
            : "Purchase lock released.",
        );
      } else if (op === "wishlist") {
        const res = await request<{ id: string }>(op, data);
        syncGroup(await request<Group>("view", { id: res.id }), true);
        setNotice("🎄 Your private wishlist has been updated.");
      } else if (op === "rotateCode") {
        const res = await request<{ id: string; code: string }>(op, data);
        syncGroup(await request<Group>("view", { id: res.id }));
        setNotice(`New invite code generated: ${res.code}`);
      } else if (op === "leave") {
        await request<{ id: string; left: boolean }>(op, data);
        setGroup(undefined);
        setMatch(undefined);
        setWishDirty(false);
        setBlocked([]);
        setGroups(await request<GroupSummary[]>("list"));
        setNotice("You have left the exchange.");
      } else {
        if (op !== "view") setMatch(undefined);
        const res =
          op === "view"
            ? (data as { id: string })
            : await request<{ id: string }>(op, data);
        if (op === "remove") {
          setBlocked([]);
          setMatch(undefined);
          setNotice(
            "Member removed. Remaining matches stay sealed and unchanged wherever possible.",
          );
        }
        if (op === "draw") {
          setNotice("🎅 Names drawn and sealed with AES-256-GCM!");
        }
        const nextView = await request<Group>("view", { id: res.id });
        // On silent background poll, keep current match & unsaved edits untouched.
        if (!silent && op === "view" && (nextView.matchChanged || !nextView.hasRevealed)) {
          setMatch(undefined);
        }
        if (!silent && op === "view") {
          setMatch(undefined);
        }
        syncGroup(nextView);
      }
    } catch (e) {
      if (silent) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      // Clear stale recipient card if a dropout changed the match before purchase.
      if (op === "purchase" && g) {
        try {
          const refreshed = await request<Group>("view", { id: g.id });
          if (refreshed.matchChanged || !refreshed.hasRevealed) {
            setMatch(undefined);
          }
          syncGroup(refreshed);
        } catch {
          // Keep original error visible.
        }
      }
    } finally {
      if (!silent) setBusy("");
    }
  }

  useEffect(() => {
    void run("list");
  }, []);

  // Countdown tick (only depends on group open status & reveal timestamp)
  useEffect(() => {
    if (!g || g.opened) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => {
      if (Date.now() >= g.revealAt && !busyRef.current) {
        void run("view", { id: g.id }, true);
      }
    }, 15000);
    return () => {
      clearInterval(timer);
      clearInterval(poll);
    };
  }, [g?.id, g?.opened, g?.revealAt]);

  function renderForm(isJoin: boolean) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const value = (key: string) => String(f.get(key) ?? "").trim();
          const min = Number(value("min"));
          const max = Number(value("max"));
          const currency = value("currency").toUpperCase();

          if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max <= 0) {
            setError("Please enter valid budget numbers (maximum must be greater than 0).");
            return;
          }
          if (min > max) {
            setError("Minimum budget cannot exceed maximum budget.");
            return;
          }
          if (!/^[A-Z]{3}$/.test(currency)) {
            setError("Use a 3-letter currency code such as INR or USD.");
            return;
          }

          const input = {
            name: value("name"),
            budget: { currency, min, max },
          };

          if (isJoin) {
            const items = parseWishlist(value("items"));
            if (items.length < 3 || items.length > 5) {
              setError("Please add between 3 and 5 wishlist items (one per line).");
              return;
            }
            void run("join", {
              code: value("code").toUpperCase(),
              input: { ...input, wishlist: items },
            });
          } else {
            const revealAt = new Date(value("date")).getTime();
            if (!Number.isFinite(revealAt) || revealAt <= Date.now()) {
              setError("Please choose a future reveal date and time.");
              return;
            }
            void run("create", {
              input: { ...input, revealAt },
            });
          }
        }}
      >
        {isJoin && (
          <label>
            Invite code
            <input
              required
              name="code"
              placeholder="16-character code from your host"
              style={{ textTransform: "uppercase" }}
            />
          </label>
        )}
        <label>
          {isJoin ? "Your display name" : "Group name"}
          <input name="name" required maxLength={60} placeholder={isJoin ? "e.g. Maya" : "e.g. Friendsmas 2026"} />
        </label>
        <div className="row">
          <label>
            Min budget
            <input
              required
              name="min"
              type="number"
              placeholder="300"
              min="0"
              step="0.01"
            />
          </label>
          <label>
            Max budget
            <input
              required
              name="max"
              type="number"
              placeholder="750"
              min="0.01"
              step="0.01"
            />
          </label>
          <label>
            Currency
            <input
              required
              name="currency"
              type="text"
              placeholder="INR"
              defaultValue="INR"
              maxLength={3}
              minLength={3}
              style={{ textTransform: "uppercase" }}
            />
          </label>
        </div>
        {isJoin ? (
          <label>
            Private wishlist · 3–5 items, one per line
            <textarea
              name="items"
              required
              rows={4}
              placeholder={"Warm wool scarf\nHardcover novel\nCeramic mug"}
            />
          </label>
        ) : (
          <label>
            Reveal time · your local time
            <input
              required
              name="date"
              type="datetime-local"
              min={defaultRevealLocal(1)}
              defaultValue={defaultRevealLocal(5)}
            />
          </label>
        )}
        <button>{isJoin ? "🎁 Join group" : "🎄 Create group"}</button>
      </form>
    );
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy automatically — select the code manually.");
    }
  }

  const secondsLeft = g ? Math.max(0, Math.ceil((g.revealAt - now) / 1000)) : 0;
  const readyCount = g?.roster ? g.roster.filter((m) => m.filled).length : 0;
  const wishlistItems = parseWishlist(wishDraft);

  return (
    <fieldset disabled={Boolean(busy)}>
      {busy === "draw" && (
        <section className="card">
          <aside>
            {gobbo}
            <strong>🎅 Santa &amp; Gobbo are sealing the matches…</strong>
          </aside>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p className="notice ok">{notice}</p>}

      {!g ? (
        <>
          <section>
            <h2>🎄 Your exchanges</h2>
            {groups.length ? (
              <div className="group-grid">
                {groups.map((x) => (
                  <button
                    key={x.id}
                    className="group-btn"
                    onClick={() => run("view", { id: x.id })}
                  >
                    <span>🎁 {x.name}</span>
                    <span>Open →</span>
                  </button>
                ))}
              </div>
            ) : (
              !busy && (
                <aside>
                  {gobbo}
                  <p className="muted">
                    No groups yet. Create a holiday exchange or join with an invite code!
                  </p>
                </aside>
              )
            )}
          </section>
          <details open={groups.length === 0}>
            <summary>🎅 Create a Secret Santa group</summary>
            {renderForm(false)}
          </details>
          <details>
            <summary>🎟️ Join with an invite code</summary>
            {renderForm(true)}
          </details>
        </>
      ) : (
        <>
          <div className="toolbar">
            <button className="secondary" onClick={() => run("list")}>
              ← Groups
            </button>
            <button
              className="secondary"
              onClick={() => run("view", { id: g.id })}
            >
              {busy === "view" ? "Refreshing…" : "↻ Refresh"}
            </button>
          </div>

          <section>
            <h2>🎁 {g.name}</h2>
            <p className="muted" style={{ margin: "0 0 8px" }}>
              Budget: {amount(g.budget)} · {g.count} friend
              {g.count === 1 ? "" : "s"}
            </p>
            <div className="pills">
              <span className={`pill ${g.drawn ? "" : "santa"}`}>
                {g.drawn ? "🔐 Draw sealed" : "⏳ Waiting for draw"}
              </span>
              <span className={`pill ${g.drawn && g.opened ? "" : "gold"}`}>
                {!g.drawn
                  ? "🎁 Draw pending"
                  : g.opened
                    ? "🎉 Reveal open"
                    : "🔒 Locked until reveal"}
              </span>
              {g.host && <span className="pill santa">🎅 Organizer</span>}
              {g.active && g.purchased && (
                <span className="pill gold">🎁 Gift locked</span>
              )}
              {g.active && g.hasRevealed && !g.purchased && (
                <span className="pill">👀 Match viewed</span>
              )}
            </div>

            {g.matchChanged && (
              <p className="notice warn">
                ⚠️ Your match changed after a group update. Please reveal again
                and double-check your recipient before buying a gift!
              </p>
            )}

            <div className="countdown">
              <span className="muted">
                Reveal time · {new Date(g.revealAt).toLocaleString()}
              </span>
              <h3>
                {!g.drawn && g.opened
                  ? "🎅 Draw names to unlock reveals!"
                  : g.opened
                    ? "🎄 It’s Reveal Time! Ho Ho Ho!"
                    : secondsLeft
                      ? `⏳ ${formatCountdown(secondsLeft)}`
                      : "🔔 Waiting for the next minute check…"}
              </h3>
            </div>

            {g.active && g.drawn && g.opened && !match && (
              <div style={{ textAlign: "center", marginTop: 14 }}>
                <button onClick={() => run("reveal", { id: g.id })}>
                  {g.hasRevealed ? "🎁 View my match again" : "🎅 Reveal my match"}
                </button>
              </div>
            )}

            {match && (
              <div className="match-card">
                {gobbo}
                <h2>🎅 You drew {match.name}!</h2>
                <p className="muted">Private wishlist — only visible to you</p>
                <ul className="match-list">
                  {match.wishlist.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
                <p className="muted">
                  {g.purchased
                    ? "Your gift is marked purchased. This match is locked if someone else leaves."
                    : "Once you buy the gift, lock it below so a dropout won’t reassign you."}
                </p>
                <button
                  className={g.purchased ? "secondary" : "gold"}
                  onClick={() =>
                    run("purchase", {
                      id: g.id,
                      purchased: !g.purchased,
                      version: g.version,
                    })
                  }
                >
                  {g.purchased
                    ? "🔓 Release purchase lock"
                    : "🎁 Mark gift purchased (lock match)"}
                </button>
              </div>
            )}

            {g.active && g.drawn && g.opened && !match && g.purchased && (
              <div className="notice warn">
                🎁 You have marked your gift as purchased (match protected).{" "}
                <button
                  className="secondary"
                  style={{ marginLeft: 8 }}
                  onClick={() =>
                    run("purchase", {
                      id: g.id,
                      purchased: false,
                      version: g.version,
                    })
                  }
                >
                  Release purchase lock
                </button>
              </div>
            )}

            {!g.drawn && (
              <p className="muted" style={{ marginTop: 10 }}>
                Waiting for the organizer to draw names.
              </p>
            )}
          </section>

          {g.active && g.myWishlist && (
            <details>
              <summary>
                📝 Your private wishlist ({g.myWishlist.length} items)
                {wishDirty ? " · unsaved changes" : ""}
              </summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const items = parseWishlist(wishDraft);
                  if (items.length < 3 || items.length > 5) {
                    setError("Please list between 3 and 5 items (one per line).");
                    return;
                  }
                  void run("wishlist", { id: g.id, wishlist: items });
                }}
              >
                <label>
                  Update your wishlist · 3–5 items, one per line
                  <textarea
                    rows={5}
                    value={wishDraft}
                    onChange={(e) => {
                      setWishDraft(e.target.value);
                      setWishDirty(true);
                    }}
                    required
                  />
                </label>
                <p className="muted">
                  {wishlistItems.length} / 5 items · Only your Secret Santa sees
                  this after reveal.
                </p>
                <button className="pine">Save wishlist</button>
              </form>
            </details>
          )}

          {g.roster && (
            <section>
              <h3>🎅 Organizer dashboard</h3>

              {!g.drawn && g.code && (
                <div className="code-bar">
                  <div>
                    <div className="muted">Shareable invite code</div>
                    <strong className="invite-code">{g.code}</strong>
                  </div>
                  <div>
                    <button
                      type="button"
                      className="pine"
                      onClick={() => copyCode(g.code!)}
                    >
                      {copied ? "✓ Copied!" : "Copy code"}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        if (
                          confirm(
                            "Rotate the invite code? The previous code will stop working.",
                          )
                        )
                          void run("rotateCode", { id: g.id });
                      }}
                    >
                      ↻ Rotate
                    </button>
                  </div>
                </div>
              )}

              {!g.drawn && !g.active && (
                <p className="muted">
                  Want to participate too? Go back to Groups and join using this
                  invite code.
                </p>
              )}

              <div className="stats">
                <div className="stat">
                  <strong>{g.count}</strong>
                  <span>Participants</span>
                </div>
                <div className="stat">
                  <strong>
                    {readyCount}/{g.count}
                  </strong>
                  <span>Wishlists ready</span>
                </div>
                {g.drawn && (
                  <div className="stat">
                    <strong>
                      {g.seen ?? 0}/{g.count}
                    </strong>
                    <span>Matches viewed</span>
                  </div>
                )}
                {!!g.redraws && (
                  <div className="stat">
                    <strong>{g.redraws}</strong>
                    <span>Full redraws</span>
                  </div>
                )}
              </div>

              {warnings(g.budget, g.roster).map((w) => (
                <p key={w} role="alert">
                  {w}
                </p>
              ))}

              <h3>🎄 Friend circle</h3>
              <div className="circle-wrap">
                <div className="circle">
                  {g.roster.map((m, i) => {
                    const a = (i * 2 * Math.PI) / g.count;
                    return (
                      <span
                        key={m.id}
                        style={{
                          left: 50 + 40 * Math.sin(a) + "%",
                          top: 50 - 40 * Math.cos(a) + "%",
                        }}
                      >
                        {m.name.slice(0, 10)}
                      </span>
                    );
                  })}
                </div>
              </div>
              <p className="muted" style={{ textAlign: "center" }}>
                Join order only · matches stay secret even from the organizer
              </p>

              <h3>Roster</h3>
              {g.roster.map((m) => (
                <div className="friend" key={m.id}>
                  <div>
                    <strong>{m.name}</strong>
                    <div className="friend-meta">
                      {amount(m.budget)} ·{" "}
                      {m.filled ? "✓ Wishlist ready" : "Waiting for wishlist"}
                    </div>
                  </div>
                  <button
                    className="danger"
                    onClick={() => {
                      if (confirm(`Remove ${m.name} from this group?`))
                        void run("remove", { id: g.id, target: m.id });
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}

              {g.drawn && g.blocked && g.blocked.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <h3>Saved exclusions</h3>
                  <div className="chips">
                    {g.blocked.map((p) => (
                      <span className="pill santa" key={p.join(":")}>
                        {p
                          .map((id) => g.roster!.find((m) => m.id === id)?.name ?? id)
                          .join(" → ")}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {!g.drawn && g.count >= 2 && (
                <div style={{ marginTop: 20 }}>
                  <h3>Forbidden pairs</h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!giver || !receiver || giver === receiver) {
                        setError("Choose two different friends for an exclusion.");
                        return;
                      }
                      if (
                        !blocked.some(
                          ([a, b]) => a === giver && b === receiver,
                        )
                      ) {
                        setBlocked([...blocked, [giver, receiver]]);
                      }
                    }}
                  >
                    <div className="row">
                      <label htmlFor="excl-giver">
                        Giver
                        <select
                          id="excl-giver"
                          name="giver"
                          value={giver}
                          onChange={(e) => setGiver(e.target.value)}
                        >
                          {g.roster.map((m) => (
                            <option value={m.id} key={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label htmlFor="excl-receiver">
                        Cannot give to
                        <select
                          id="excl-receiver"
                          name="receiver"
                          value={receiver}
                          onChange={(e) => setReceiver(e.target.value)}
                        >
                          {g.roster.map((m) => (
                            <option value={m.id} key={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <button type="submit" className="secondary">
                      + Add exclusion
                    </button>
                  </form>

                  {blocked.length > 0 && (
                    <div className="chips">
                      {blocked.map((p) => (
                        <button
                          type="button"
                          className="chip"
                          key={p.join(":")}
                          onClick={() =>
                            setBlocked(blocked.filter((x) => x !== p))
                          }
                        >
                          {p
                            .map(
                              (id) => g.roster!.find((m) => m.id === id)?.name,
                            )
                            .join(" → ")}{" "}
                          ×
                        </button>
                      ))}
                    </div>
                  )}

                  <p className="muted">
                    Exclusions save when you draw. Add both directions to block a
                    couple from matching each other.
                  </p>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Draw names now? The invite code will close once matches are sealed.",
                        )
                      )
                        void run("draw", { id: g.id, blocked });
                    }}
                  >
                    🎄 Draw names
                  </button>
                </div>
              )}
            </section>
          )}

          {g.active && !g.host && (
            <section>
              <div className="leave-box">
                <div>
                  <strong>Need to drop out?</strong>
                  <div className="muted">
                    Remaining matches are repaired automatically with minimal
                    changes.
                  </div>
                </div>
                <button
                  className="danger"
                  onClick={() => {
                    if (
                      confirm(
                        `Leave "${g.name}"? This cannot be undone automatically.`,
                      )
                    )
                      void run("leave", { id: g.id });
                  }}
                >
                  Leave group
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </fieldset>
  );
}

createRoot(document.getElementById("root")!).render(
  <>
    <div className="snow" aria-hidden="true">
      <span>❄</span>
      <span>❅</span>
      <span>❆</span>
      <span>❄</span>
      <span>❅</span>
      <span>❆</span>
      <span>❄</span>
      <span>❅</span>
    </div>
    <main>
      <header className="hero">
        <div>
          <span className="hero-kicker">❄ AWS Winter Hacks 2026</span>
          <h1>Secret Santa, Sorted</h1>
          <p className="hero-sub">
            Privacy-first gift exchanges · AWS Lambda, DynamoDB &amp; KMS
          </p>
        </div>
        <div className="hero-badge" aria-hidden="true">
          🎅
        </div>
      </header>
      <App />
      <footer className="festive-footer">
        🎄 Made with festive cheer for Winter Hacks · Zero spoilers guaranteed
      </footer>
    </main>
  </>,
);
