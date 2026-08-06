import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { createApp } from "../src/app.mjs";
import {
  requirePrivateGenerationApi,
  requireWechatCloudUser,
  resolveWechatIdentity,
} from "../src/middleware/auth.mjs";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
});

function responseMock() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function validWechatHeaders(overrides = {}) {
  return {
    "x-wx-openid": "openid_user_123456",
    "x-wx-appid": "wx-test-allowed-app",
    "x-wx-env": "prod-test-env",
    "x-wx-source": "wx_client",
    ...overrides,
  };
}

test("accepts a callContainer identity without conflating TCB_ENV", () => {
  process.env.TCB_ENV = "server-storage-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  delete process.env.WECHAT_ENV_IDS;
  const result = resolveWechatIdentity({ headers: validWechatHeaders() });
  assert.equal(result.ok, true);
  assert.equal(result.auth.subject, "openid_user_123456");
});

test("accepts a caller environment from the optional allowlist", () => {
  process.env.TCB_ENV = "server-storage-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  process.env.WECHAT_ENV_IDS = "another-env, prod-test-env";
  const result = resolveWechatIdentity({ headers: validWechatHeaders() });
  assert.equal(result.ok, true);
});

test("rejects a caller environment outside the optional allowlist", () => {
  process.env.TCB_ENV = "server-storage-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  process.env.WECHAT_ENV_IDS = "allowed-caller-env";
  const result = resolveWechatIdentity({ headers: validWechatHeaders() });
  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  assert.equal(result.code, "WECHAT_ENV_MISMATCH");
});

test("accepts a verified identity when CloudBase omits X-WX-SOURCE", () => {
  process.env.TCB_ENV = "server-storage-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  const result = resolveWechatIdentity({
    headers: validWechatHeaders({ "x-wx-source": "" }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.auth.source, "cloudbase");
});

test("rejects an unsupported source when CloudBase provides one", () => {
  process.env.TCB_ENV = "server-storage-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  const result = resolveWechatIdentity({
    headers: validWechatHeaders({ "x-wx-source": "public_web" }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 401);
  assert.equal(result.code, "WECHAT_SOURCE_UNSUPPORTED");
});

test("rejects a spoofable devtools source without OpenID", () => {
  process.env.TCB_ENV = "prod-test-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  const result = resolveWechatIdentity({
    headers: validWechatHeaders({ "x-wx-openid": "" }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "WECHAT_IDENTITY_REQUIRED");
});

test("rejects an unexpected Mini Program AppID", () => {
  process.env.TCB_ENV = "prod-test-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  const result = resolveWechatIdentity({
    headers: validWechatHeaders({ "x-wx-appid": "wx-test-other-app" }),
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "WECHAT_IDENTITY_REQUIRED");
});

test("fails closed when the AppID allowlist is missing", () => {
  process.env.TCB_ENV = "prod-test-env";
  delete process.env.WECHAT_APPIDS;
  const result = resolveWechatIdentity({ headers: validWechatHeaders() });
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
  assert.equal(result.code, "AUTH_CONFIG_MISSING");
});

test("cloud task middleware rejects anonymous requests", () => {
  process.env.TCB_ENV = "prod-test-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  const res = responseMock();
  let nextCalled = false;
  requireWechatCloudUser({ headers: {} }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 401);
});

test("private generation API accepts only the configured bearer token", () => {
  delete process.env.TCB_ENV;
  process.env.NODE_ENV = "production";
  process.env.GENERATION_API_TOKEN = "a-secure-random-token-with-32-characters";

  const acceptedReq = {
    headers: {
      authorization: `Bearer ${process.env.GENERATION_API_TOKEN}`,
    },
  };
  const acceptedRes = responseMock();
  let nextCalled = false;
  requirePrivateGenerationApi(acceptedReq, acceptedRes, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);

  const deniedRes = responseMock();
  requirePrivateGenerationApi(
    { headers: { authorization: "Bearer wrong-token" } },
    deniedRes,
    () => assert.fail("wrong token must not pass")
  );
  assert.equal(deniedRes.statusCode, 401);
});

test("all deployed generation and task routes deny anonymous callers", async (t) => {
  process.env.NODE_ENV = "production";
  process.env.TCB_ENV = "prod-test-env";
  process.env.WECHAT_APPIDS = "wx-test-allowed-app";
  delete process.env.GENERATION_API_TOKEN;

  const server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const requests = [
    ["POST", "/api/analyze"],
    ["POST", "/api/facade-transfer"],
    ["POST", "/api/tasks"],
    ["GET", "/api/tasks/example"],
    ["POST", "/api/cloud/tasks"],
    ["GET", "/api/cloud/tasks/example"],
    ["GET", "/api/cloud/tasks/example/image-data"],
  ];

  for (const [method, path] of requests) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: method === "POST" ? "{}" : undefined,
    });
    assert.equal(response.status, 401, `${method} ${path}`);
  }

  const health = await fetch(`${base}/api/cloud/health`);
  assert.equal(health.status, 200);
  assert.equal("tcb_env" in (await health.json()), false);
});
