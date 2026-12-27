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
} = {}) {
  return new Request("https://worker.test/", {
    method,
    headers: {
      Origin: origin,
      "X-Builder-Passcode": passcode,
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
  assert.match(requestBody.messages[0].content, /cannabis-industry journalist/);
  assert.deepEqual(
    requestBody.tools.map((tool) => tool.function.name),
    ["search_web"],
  );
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
