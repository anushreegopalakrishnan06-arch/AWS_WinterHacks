import React from "react";
import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import { Amplify } from "aws-amplify";
import {
  signUp,
  signIn,
  signOut,
  confirmSignUp,
  fetchAuthSession,
} from "aws-amplify/auth";
const env = import.meta.env;
const configured = env.VITE_POOL_ID && env.VITE_CLIENT_ID && env.VITE_API;
if (configured)
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: env.VITE_POOL_ID,
        userPoolClientId: env.VITE_CLIENT_ID,
      },
    },
  });
function App() {
  const [mode, set] = useState("Sign in"),
    [email, E] = useState(""),
    [error, err] = useState("");
  useEffect(() => {
    if (configured)
      fetchAuthSession()
        .then((s) => {
          if (s.tokens) set("Home");
        })
        .catch((e) => err(e.message));
  }, []);
  if (!configured)
    return (
      <p>Connect Cognito and the API using .env.example to get started.</p>
    );
  if (mode === "Home")
    return (
      <>
        <button
          onClick={() =>
            signOut()
              .then(() => set("Sign in"))
              .catch((e) => err(e.message))
          }
        >
          Sign out
        </button>
        <Home />
      </>
    );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const password = String(new FormData(e.currentTarget).get("secret")),
          username = email.trim();
        err("");
        try {
          if (mode === "Sign up") {
            const r = await signUp({
              username,
              password,
              options: { userAttributes: { email: username } },
            });
            set(r.isSignUpComplete ? "Sign in" : "Verify email");
          } else if (mode === "Verify email") {
            await confirmSignUp({ username, confirmationCode: password });
            set("Sign in");
          } else {
            const r = await signIn({ username, password });
            if (r.isSignedIn) set("Home");
            else if (r.nextStep.signInStep === "CONFIRM_SIGN_UP")
              set("Verify email");
            else err(r.nextStep.signInStep);
          }
        } catch (e) {
          err(String(e));
        }
      }}
    >
      <h2>{mode}</h2>
      <label>
        Email
        <input
          required
          type="email"
          value={email}
          onChange={(e) => E(e.target.value)}
        />
      </label>
      <label>
        {mode === "Verify email" ? "Code from your email" : "Password"}
        <input
          key={mode}
          name="secret"
          required
          type={mode === "Verify email" ? "text" : "password"}
        />
      </label>
      <p role="alert">{error}</p>
      <button>{mode}</button>{" "}
      <button
        type="button"
        onClick={() => {
          err("");
          set(mode === "Sign in" ? "Sign up" : "Sign in");
        }}
      >
        {mode === "Sign in" ? "Sign up" : "Sign in"}
      </button>
    </form>
  );
}
import "./style.css";
import { warnings, type Budget } from "./budget";
type Friend = { name: string; id: string; budget: Budget; filled: boolean };
type Group = {
  id: string;
  name: string;
  budget: Budget;
  count: number;
  active: boolean;
  drawn: boolean;
  opened: boolean;
  revealAt: number;
  code?: string;
  roster?: Friend[];
  seen?: number;
  redraws?: number;
};
type Match = { name: string; wishlist: string[] };
const amount = (b: Budget) => b.currency + " " + b.min + "–" + b.max;
const gobbo = <img src="/gobbo.svg" alt="Gobbo the Christmas goblin" />;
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
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Could not connect");
  return result;
}
function Home() {
  const [groups, list] = useState<Group[]>([]),
    [g, view] = useState<Group>(),
    [match, reveal] = useState<Match>(),
    [blocked, block] = useState<string[][]>([]),
    [busy, wait] = useState(""),
    [error, err] = useState(""),
    [removed, notice] = useState(false),
    [now, tick] = useState(Date.now());
  async function run(op: string, data: object = {}) {
    wait(op);
    err("");
    try {
      if (op === "list") {
        view(undefined);
        list(await request<Group[]>("list"));
        block([]);
        notice(false);
      } else if (op === "reveal") reveal(await request<Match>(op, data));
      else {
        reveal(undefined);
        const { id } =
          op === "view"
            ? (data as { id: string })
            : await request<{ id: string }>(op, data);
        if (op === "remove") {
          notice(true);
          block([]);
        }
        view(await request<Group>("view", { id }));
      }
    } catch (e) {
      err(String(e));
    } finally {
      wait("");
    }
  }
  useEffect(() => {
    void run("list");
  }, []);
  useEffect(() => {
    if (!g || g.opened) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    const poll = setInterval(() => {
      if (Date.now() >= g.revealAt && !busy) void run("view", { id: g.id });
    }, 15000);
    return () => {
      clearInterval(timer);
      clearInterval(poll);
    };
  }, [g, busy]);
  function form(join: boolean) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget),
            value = (key: string) => String(f.get(key)).trim();
          const input = {
            name: value("name"),
            budget: {
              currency: value("currency"),
              min: +value("min"),
              max: +value("max"),
            },
          };
          if (join)
            void run("join", {
              code: value("code"),
              input: {
                ...input,
                wishlist: value("items")
                  .split("\n")
                  .map((x) => x.trim())
                  .filter(Boolean),
              },
            });
          else
            void run("create", {
              input: { ...input, revealAt: new Date(value("date")).getTime() },
            });
        }}
      >
        {join && (
          <label>
            Join code
            <input required name="code" />
          </label>
        )}
        <label>
          {join ? "Your name" : "Group name"}
          <input name="name" required maxLength={60} />
        </label>
        <div className="row">
          {["min", "max", "currency"].map((k) => (
            <label key={k}>
              {k}
              <input
                required
                name={k}
                type={k === "currency" ? "text" : "number"}
                placeholder={k === "currency" ? "USD" : "0"}
                min="0"
                step=".01"
                maxLength={3}
              />
            </label>
          ))}
        </div>
        {join ? (
          <label>
            Private wishlist · 3–5 items, one per line
            <textarea name="items" required rows={5} />
          </label>
        ) : (
          <label>
            Reveal time · your local time
            <input required name="date" type="datetime-local" />
          </label>
        )}
        <button>{join ? "Join group" : "Create group"}</button>
      </form>
    );
  }
  const left = g ? Math.max(0, Math.ceil((g.revealAt - now) / 1000)) : 0;
  return (
    <fieldset disabled={!!busy}>
      {busy === "draw" && <aside>{gobbo}Gobbo is drawing names…</aside>}
      {error && <p role="alert">{error}</p>}
      {!g ? (
        <>
          <h2>Your exchanges</h2>
          {groups.length
            ? groups.map((x) => (
                <button key={x.id} onClick={() => run("view", { id: x.id })}>
                  {x.name} →
                </button>
              ))
            : !busy && <aside>{gobbo}No groups yet, Gobbo is waiting</aside>}
          <details>
            <summary>Create a group</summary>
            {form(false)}
          </details>
          <details>
            <summary>Join with a code</summary>
            {form(true)}
          </details>
        </>
      ) : (
        <>
          <button onClick={() => run("list")}>← Groups</button>
          <button onClick={() => run("view", { id: g.id })}>Refresh</button>
          <h2>{g.name}</h2>
          <p>
            {amount(g.budget)} · {g.count} friends
          </p>
          <section>
            Reveal · {new Date(g.revealAt).toLocaleString()}
            <h3>
              {g.opened
                ? "Reveal time!"
                : left
                  ? Math.floor(left / 86400) +
                    "d " +
                    (Math.floor(left / 3600) % 24) +
                    "h " +
                    (Math.floor(left / 60) % 60) +
                    "m " +
                    (left % 60) +
                    "s"
                  : "Waiting for the next minute check…"}
            </h3>
            {g.active && g.drawn && g.opened && !match && (
              <button onClick={() => run("reveal", { id: g.id })}>
                Reveal my match
              </button>
            )}
            {match && (
              <aside>
                {gobbo}
                <h2>You drew {match.name}!</h2>
                {match.wishlist.map((x, i) => (
                  <p key={i}>{x}</p>
                ))}
              </aside>
            )}
            {!g.drawn && <p>Waiting for the draw</p>}
          </section>
          {g.roster && (
            <>
              {!g.drawn && (
                <p>
                  Share code <strong>{g.code}</strong>
                  {!g.active &&
                    " · Join with this code from Groups to play too."}
                </p>
              )}
              {removed && (
                <aside>
                  {gobbo}Member removed. {g.drawn ? "Matches are sealed." : ""}
                </aside>
              )}
              {!!g.redraws && (
                <p>Organizer only · Full redraws recorded: {g.redraws}</p>
              )}
              {g.drawn && (
                <p>
                  {g.seen} of {g.count} have seen their match.
                </p>
              )}
              {warnings(g.budget, g.roster).map((w) => (
                <p key={w} role="alert">
                  {w}
                </p>
              ))}
              <h3>Friend circle</h3>
              <div
                className="circle"
                style={{ height: Math.max(240, g.count * 32) }}
              >
                {g.roster.map((m, i) => {
                  const a = (i * 2 * Math.PI) / g.count;
                  return (
                    <span
                      key={m.id}
                      style={{
                        left: 50 + 38 * Math.sin(a) + "%",
                        top: 50 - 40 * Math.cos(a) + "%",
                      }}
                    >
                      {m.name.slice(0, 8)}
                    </span>
                  );
                })}
              </div>
              <small>Join order only · matches stay private</small>
              {g.roster.map((m) => (
                <div className="friend" key={m.id}>
                  <div>
                    {m.name} · {amount(m.budget)}
                    <br />
                    {m.filled ? "✓ Wishlist ready" : "Waiting"}
                  </div>
                  <button
                    onClick={() => {
                      if (confirm("Remove " + m.name + " from this group?"))
                        void run("remove", { id: g.id, target: m.id });
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
              {!g.drawn && g.count >= 2 && (
                <section>
                  <h3>Forbidden pairs</h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const p = Array.from(
                        new FormData(e.currentTarget).values(),
                        String,
                      );
                      if (
                        p[0] !== p[1] &&
                        !blocked.some((x) => x.join() === p.join())
                      )
                        block([...blocked, p]);
                    }}
                  >
                    {["Giver", "Cannot give to"].map((k, i) => (
                      <label key={k}>
                        {k}
                        <select name={k} defaultValue={g.roster![i].id}>
                          {g.roster!.map((m) => (
                            <option value={m.id} key={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                    <button>Add exclusion</button>
                  </form>
                  {blocked.map((p) => (
                    <button
                      key={p.join()}
                      onClick={() => block(blocked.filter((x) => x !== p))}
                    >
                      {p
                        .map((id) => g.roster!.find((m) => m.id === id)?.name)
                        .join(" → ")}{" "}
                      ×
                    </button>
                  ))}
                  <p>
                    Exclusions save with the draw. Add both directions to block
                    a couple.
                  </p>
                  <button onClick={() => run("draw", { id: g.id, blocked })}>
                    Draw names
                  </button>
                </section>
              )}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
createRoot(document.getElementById("root")!).render(
  <main>
    <h1>Secret Santa, Sorted</h1>
    <App />
  </main>,
);
