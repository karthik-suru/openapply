// Password management integration tests: forgot/reset flow and password change.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.js";

process.env.OPENAPPLY_OFFLINE = "1";

let server;
let db;
let base;

async function req(method, path, { body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data, setCookies };
}

function sessionCookie(res) {
  for (const c of res.setCookies) {
    const m = /openapply_session=([^;]+)/.exec(c);
    if (m && m[1]) return `openapply_session=${m[1]}`;
  }
  return "";
}

let counter = 0;
async function newUser(password = "OriginalPass1") {
  counter += 1;
  const email = `pw-user-${counter}-${Date.now()}@example.com`;
  const res = await req("POST", "/api/auth/signup", { body: { name: `PW User ${counter}`, email, password } });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return { email, password, cookie: sessionCookie(res) };
}

before(async () => {
  const created = await createApp({ dbPath: ":memory:" });
  db = created.db;
  server = await new Promise((resolve) => {
    const s = created.app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  try {
    await db.close();
  } catch {
    /* ignore */
  }
});

test("forgot password does not reveal unknown emails and validates input", async () => {
  const unknown = await req("POST", "/api/auth/forgot", { body: { email: "nobody-here@example.com" } });
  assert.equal(unknown.status, 200);
  assert.deepEqual(unknown.data, { ok: true });

  const invalid = await req("POST", "/api/auth/forgot", { body: { email: "not-an-email" } });
  assert.equal(invalid.status, 400);
});

test("forgot + reset: token is single-use, hashed at rest, updates password and signs out sessions", async () => {
  const user = await newUser("StartPass123");

  const forgot = await req("POST", "/api/auth/forgot", { body: { email: user.email } });
  assert.equal(forgot.status, 200);
  assert.equal(typeof forgot.data.resetToken, "string");
  assert.match(forgot.data.resetToken, /^oa_[0-9a-f]{64}$/);

  // Only the SHA-256 hash is stored, never the raw token.
  const stored = await db.prepare("SELECT * FROM reset_tokens ORDER BY created_at DESC").all();
  assert.ok(stored.length >= 1);
  assert.ok(stored.every((row) => row.token_hash !== forgot.data.resetToken));
  assert.ok(stored.some((row) => row.token_hash.length === 64));

  // Wrong token is rejected.
  const bad = await req("PUT", "/api/auth/reset", { body: { token: "oa_wrong", newPassword: "NewPass456" } });
  assert.equal(bad.status, 400);

  // Short password is rejected without consuming the token.
  const short = await req("PUT", "/api/auth/reset", { body: { token: forgot.data.resetToken, newPassword: "short" } });
  assert.equal(short.status, 400);

  // Valid reset succeeds.
  const ok = await req("PUT", "/api/auth/reset", { body: { token: forgot.data.resetToken, newPassword: "NewPass456" } });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.data, { ok: true });

  // Existing session is invalidated by the reset.
  const me = await req("GET", "/api/auth/me", { cookie: user.cookie });
  assert.equal(me.data.user, null);

  // Token cannot be reused.
  const reuse = await req("PUT", "/api/auth/reset", { body: { token: forgot.data.resetToken, newPassword: "AnotherPass789" } });
  assert.equal(reuse.status, 400);

  // Old password no longer works; new password does.
  const oldLogin = await req("POST", "/api/auth/login", { body: { email: user.email, password: user.password } });
  assert.equal(oldLogin.status, 401);
  const newLogin = await req("POST", "/api/auth/login", { body: { email: user.email, password: "NewPass456" } });
  assert.equal(newLogin.status, 200);
});

test("requesting a new reset token invalidates the previous unused token", async () => {
  const user = await newUser();
  const first = await req("POST", "/api/auth/forgot", { body: { email: user.email } });
  const second = await req("POST", "/api/auth/forgot", { body: { email: user.email } });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.notEqual(first.data.resetToken, second.data.resetToken);

  const oldToken = await req("PUT", "/api/auth/reset", { body: { token: first.data.resetToken, newPassword: "NewPass456" } });
  assert.equal(oldToken.status, 400);
  const newToken = await req("PUT", "/api/auth/reset", { body: { token: second.data.resetToken, newPassword: "NewPass456" } });
  assert.equal(newToken.status, 200);
});

test("password change requires auth, verifies current password, and rotates sessions", async () => {
  const user = await newUser("CurrentPass1");

  const anon = await req("PUT", "/api/password-change", { body: { oldPassword: "CurrentPass1", newPassword: "ChangedPass2" } });
  assert.equal(anon.status, 401);

  const wrong = await req("PUT", "/api/password-change", {
    cookie: user.cookie,
    body: { oldPassword: "NotThePassword1", newPassword: "ChangedPass2" },
  });
  assert.equal(wrong.status, 401);

  const tooShort = await req("PUT", "/api/password-change", {
    cookie: user.cookie,
    body: { oldPassword: "CurrentPass1", newPassword: "short" },
  });
  assert.equal(tooShort.status, 400);

  const same = await req("PUT", "/api/password-change", {
    cookie: user.cookie,
    body: { oldPassword: "CurrentPass1", newPassword: "CurrentPass1" },
  });
  assert.equal(same.status, 400);

  // Second device session that should be revoked by the password change.
  const otherLogin = await req("POST", "/api/auth/login", { body: { email: user.email, password: "CurrentPass1" } });
  assert.equal(otherLogin.status, 200);
  const otherCookie = sessionCookie(otherLogin);
  assert.ok(otherCookie);

  const changed = await req("PUT", "/api/password-change", {
    cookie: user.cookie,
    body: { oldPassword: "CurrentPass1", newPassword: "ChangedPass2" },
  });
  assert.equal(changed.status, 200);
  assert.deepEqual(changed.data, { ok: true });

  // Current device receives a fresh session that still works.
  const freshCookie = sessionCookie(changed);
  assert.ok(freshCookie);
  const me = await req("GET", "/api/auth/me", { cookie: freshCookie });
  assert.equal(me.data.user?.email, user.email);

  // The old cookie and the other device's session are both signed out.
  const oldCookieMe = await req("GET", "/api/auth/me", { cookie: user.cookie });
  assert.equal(oldCookieMe.data.user, null);
  const otherMe = await req("GET", "/api/auth/me", { cookie: otherCookie });
  assert.equal(otherMe.data.user, null);

  // Old password fails, new password works.
  const oldLogin = await req("POST", "/api/auth/login", { body: { email: user.email, password: "CurrentPass1" } });
  assert.equal(oldLogin.status, 401);
  const newLogin = await req("POST", "/api/auth/login", { body: { email: user.email, password: "ChangedPass2" } });
  assert.equal(newLogin.status, 200);
});
