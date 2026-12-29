import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import worker from "./index.mjs";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function makeRequest({
  origin = "https://thenorthherb.github.io",
  method = "POST",
  passcode = "secret",
  body = { messages: [{ role: "user", content: "Hello Marley" }] },
  path = "/",
} = {}) {
  return new Request(`https://worker.test${path}`, {
    method,
    headers: {
      Origin: origin,
      ...(passcode === null ? {} : { "X-Builder-Passcode": passcode }),
      "Content-Type": "application/json",
    },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
}

const env = {
  BUILDER_PASSCODE: "secret",
  GITHUB_TOKEN: "test-token",
  GITHUB_MODEL: "openai/gpt-4.1",
};

test("rejects requests from origins outside the allowlist", async () => {
  const response = await worker.fetch(
    makeRequest({ origin: "https://malicious.example" }),
    env,
  );

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Origin not allowed." });
});

test("authenticates before calling GitHub Models and returns Marley reply", async () => {
  let upstreamCalled = false;
  globalThis.fetch = async () => {
    upstreamCalled = true;
    return Response.json({
      choices: [{ message: { content: "Hello!" } }],
    });
  };

  const response = await worker.fetch(
    makeRequest({ passcode: "wrong" }),
    env,
  );

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
  assert.equal(upstreamCalled, false);
});

test("requires a passcode for chat requests before calling GitHub Models", async () => {
  let upstreamCalled = false;
  globalThis.fetch = async () => {
    upstreamCalled = true;
    return Response.json({});
  };

  for (const passcode of [null, "wrong"]) {
    const response = await worker.fetch(makeRequest({ passcode }), env);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Unauthorized" });
  }
  assert.equal(upstreamCalled, false);
});

test("requires the configured passcode on chat requests", async () => {
  for (const request of [
    makeRequest(),
    makeRequest({ passcode: null }),
  ]) {
    const response = await worker.fetch(request, { ...env, BUILDER_PASSCODE: "", MARLEY_BUILDER_PASSCODE: "" });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Unauthorized" });
  }
});

test("accepts the namespaced passcode binding for chat requests", async () => {
  globalThis.fetch = async () => Response.json({
    choices: [{ message: { content: "Hello!" } }],
  });

  const response = await worker.fetch(makeRequest(), {
    ...env,
    BUILDER_PASSCODE: "",
    MARLEY_BUILDER_PASSCODE: "secret",
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply: "Hello!" });
});

test("validates an owner passcode without calling GitHub Models", async () => {
  let upstreamCalled = false;
  globalThis.fetch = async () => {
    upstreamCalled = true;
    return Response.json({});
  };

  const response = await worker.fetch(
    makeRequest({ body: { authenticate: true } }),
    env,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(upstreamCalled, false);
});

test("sends chat context to GitHub Models and returns its reply", async () => {
  let requestBody;
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return Response.json({
      choices: [{ message: { content: "Hello!" } }],
    });
  };

  const response = await worker.fetch(makeRequest(), env);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply: "Hello!" });
  assert.equal(requestBody.messages.at(-1).content, "Hello Marley");
  assert.equal(requestBody.max_tokens, 1500);
  assert.match(requestBody.messages[0].content, /cannabis-industry journalist/);
  assert.match(requestBody.messages[0].content, /fenced JSON block tagged apply-edit/);
  assert.deepEqual(
    requestBody.tools.map((tool) => tool.function.name),
    ["search_web"],
  );
});

test("applies an approved edit to main with a trailing slash using the current GitHub blob SHA", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    if (options.method !== "PUT") {
      return Response.json({ sha: "current-sha" });
    }
    return Response.json({
      commit: { html_url: "https://github.com/thenorthherb/the-north-herb/commit/abc123" },
    });
  };

  const response = await worker.fetch(
    makeRequest({
      path: "/apply/",
      body: {
        path: "chat.html",
        message: "Update Marley",
        content: "<h1>Marley</h1>\n",
      },
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    commitUrl: "https://github.com/thenorthherb/the-north-herb/commit/abc123",
  });
  assert.equal(requests.length, 2);
  assert.match(requests[0].url, /\/contents\/chat\.html\?ref=main$/);
  assert.equal(requests[1].options.method, "PUT");
  assert.deepEqual(JSON.parse(requests[1].options.body), {
    message: "Update Marley",
    content: "PGgxPk1hcmxleTwvaDE+Cg==",
    branch: "main",
    sha: "current-sha",
  });
});

test("commits rules.html to main and returns CORS headers", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    if (options.method !== "PUT") {
      return Response.json({ sha: "current-sha" });
    }
    return Response.json({
      commit: { html_url: "https://github.com/thenorthherb/the-north-herb/commit/abc123" },
    });
  };

  const response = await worker.fetch(
    makeRequest({
      path: "/apply",
      body: {
        path: "rules.html",
        message: "Update rules",
        content: "<h1>Rules</h1>\n",
      },
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    "https://thenorthherb.github.io",
  );
  assert.match(requests[0].url, /\/contents\/rules\.html\?ref=main$/);
  assert.deepEqual(JSON.parse(requests[1].options.body), {
    message: "Update rules",
    content: "PGgxPlJ1bGVzPC9oMT4K",
    branch: "main",
    sha: "current-sha",
  });
});

test("allows CORS preflight requests for apply", async () => {
  const response = await worker.fetch(
    makeRequest({ method: "OPTIONS", path: "/apply" }),
    env,
  );

  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    "https://thenorthherb.github.io",
  );
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  assert.equal(
    response.headers.get("Access-Control-Allow-Headers"),
    "Content-Type, X-Builder-Passcode",
  );
});

test("rejects unsafe apply paths before calling GitHub", async () => {
  let upstreamCalled = false;
  globalThis.fetch = async () => {
    upstreamCalled = true;
    return Response.json({});
  };

  const response = await worker.fetch(
    makeRequest({
      path: "/apply",
      body: {
        path: "posts/../chat.html",
        message: "Unsafe path",
        content: "content",
      },
    }),
    env,
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: "Invalid apply request or unsafe path.",
  });
  assert.equal(upstreamCalled, false);
});

test("returns the required server error when the GitHub token is missing for apply", async () => {
  const response = await worker.fetch(
    makeRequest({
      path: "/apply",
      body: { path: "chat.html", message: "Update", content: "content" },
    }),
    { ...env, GITHUB_TOKEN: "" },
  );

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    error: "Missing GITHUB_TOKEN secret on Cloudflare Worker north-herb-chat",
  });
});

test("accepts the namespaced passcode binding for apply requests", async () => {
  globalThis.fetch = async () => Response.json({ message: "Forbidden" }, { status: 403 });

  const response = await worker.fetch(
    makeRequest({
      path: "/apply",
      body: { path: "chat.html", message: "Update", content: "content" },
    }),
    { ...env, BUILDER_PASSCODE: "", MARLEY_BUILDER_PASSCODE: "secret" },
  );

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Forbidden" });
});

test("returns a clear error when the GitHub Contents API lookup fails", async () => {
  globalThis.fetch = async () => Response.json({ message: "Forbidden" }, { status: 403 });

  const response = await worker.fetch(
    makeRequest({
      path: "/apply",
      body: { path: "chat.html", message: "Update", content: "content" },
    }),
    env,
  );

  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    error: "Forbidden",
  });
});

test("returns a clear error when the GitHub Contents API update fails", async () => {
  globalThis.fetch = async (_url, options) =>
    options.method === "PUT"
      ? Response.json({ message: "Conflict" }, { status: 409 })
      : Response.json({ sha: "current-sha" });

  const response = await worker.fetch(
    makeRequest({
      path: "/apply",
      body: { path: "chat.html", message: "Update", content: "content" },
    }),
    env,
  );

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: "Conflict",
  });
});

test("requires the builder passcode for apply requests", async () => {
  let upstreamCalled = false;
  globalThis.fetch = async () => {
    upstreamCalled = true;
    return Response.json({});
  };

  for (const passcode of [null, "wrong"]) {
    const response = await worker.fetch(
      makeRequest({
        path: "/apply",
        passcode,
        body: { path: "chat.html", message: "Update", content: "content" },
      }),
      env,
    );

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Unauthorized" });
  }
  assert.equal(upstreamCalled, false);
});

test("exposes webhook delivery only for an explicit send request", async () => {
  let requestBody;
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return Response.json({
      choices: [{ message: { content: "Ready to send." } }],
    });
  };

  const response = await worker.fetch(
    makeRequest({
      body: {
        messages: [{ role: "user", content: "Send this dispatch." }],
      },
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(
    requestBody.tools.map((tool) => tool.function.name),
    ["search_web", "send_webhook"],
  );
});

test("returns a client error for invalid chat input", async () => {
  const response = await worker.fetch(
    makeRequest({ body: { messages: [] } }),
    env,
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: "At least one chat message is required.",
  });
});

test("forwards attached photos as vision input", async () => {
  let requestBody;
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return Response.json({
      choices: [{ message: { content: "I see a photo." } }],
    });
  };

  const response = await worker.fetch(
    makeRequest({
      body: {
        messages: [{ role: "user", content: "Describe this photo." }],
        image: [1, 2, 3],
      },
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(requestBody.messages.at(-1).content, [
    { type: "text", text: "Describe this photo." },
    {
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64,AQID" },
    },
  ]);
});

test("executes web search tool calls and returns source-aware answer", async () => {
  const requestBodies = [];
  globalThis.fetch = async (url, options) => {
    if (String(url).includes("duckduckgo.com")) {
      return new Response(
        '<a class="result__a" href="https://example.com/news">Maine &amp; news</a><a class="result__snippet">A current update.</a>',
      );
    }
    const body = JSON.parse(options.body);
    requestBodies.push(body);
    if (requestBodies.length === 1) {
      return Response.json({
        choices: [
          {
            message: {
              tool_calls: [
                {
                  id: "call-search",
                  type: "function",
                  function: {
                    name: "search_web",
                    arguments: JSON.stringify({ query: "Maine cannabis news" }),
                  },
                },
              ],
            },
          },
        ],
      });
    }
    return Response.json({
      choices: [
        {
          message: {
            content: "Maine has a current update: https://example.com/news",
          },
        },
      ],
    });
  };

  const response = await worker.fetch(makeRequest(), env);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    reply: "Maine has a current update: https://example.com/news",
  });
  assert.equal(requestBodies.length, 2);
  assert.equal(requestBodies[1].messages.at(-1).role, "tool");
  assert.match(requestBodies[1].messages.at(-1).content, /example.com\/news/);
});
