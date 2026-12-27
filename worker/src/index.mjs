const DEFAULT_ORIGIN = "https://thenorthherb.github.io";
const MAX_REQUEST_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_TOOL_STEPS = 5;
const GITHUB_REPOSITORY = "thenorthherb/the-north-herb";
const GITHUB_API = "https://api.github.com";

const TOOLS = [
  {
    type: "function",
    function: {
      name: "search_web",
      description: "Search the web for current news, rules, and sources.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          max_results: { type: "integer", default: 5 },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "send_webhook",
      description: "Send a finished dispatch or message to the configured webhook URL.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          body: { type: "string" },
        },
        required: ["title", "body"],
      },
    },
  },
];

function getAllowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || DEFAULT_ORIGIN)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return {};
  if (!getAllowedOrigins(env).includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Builder-Passcode",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(status, body, cors = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...cors,
    },
  });
}

function isAllowedEditPath(path) {
  return (
    path === "index.html" ||
    path === "article.html" ||
    path === "chat.html" ||
    path === "posts.json" ||
    /^posts\/[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.test(path)
  );
}

function encodeBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

async function githubErrorResponse(response, cors) {
  const responseText = await response.text();
  let message = responseText;
  try {
    const body = JSON.parse(responseText);
    if (body && typeof body.message === "string") message = body.message;
  } catch {
    // Preserve non-JSON error messages from GitHub as-is.
  }
  return jsonResponse(
    response.status,
    { error: message || response.statusText || "GitHub API request failed." },
    cors,
  );
}

async function applyEdit(body, env, cors) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    typeof body.path !== "string" ||
    !isAllowedEditPath(body.path) ||
    typeof body.content !== "string" ||
    typeof body.message !== "string" ||
    !body.message.trim()
  ) {
    return jsonResponse(400, { error: "Invalid apply request or unsafe path." }, cors);
  }
  const apiUrl = `${GITHUB_API}/repos/${GITHUB_REPOSITORY}/contents/${body.path}`;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${env.GITHUB_TOKEN}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "TheNorthHerbMarley/1.0",
  };
  let sha;
  const current = await fetch(`${apiUrl}?ref=main`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (current.ok) {
    const file = await current.json();
    if (typeof file.sha !== "string") {
      return jsonResponse(502, { error: "GitHub did not return the current file SHA." }, cors);
    }
    sha = file.sha;
  } else if (current.status !== 404) {
    return githubErrorResponse(current, cors);
  }

  const update = await fetch(apiUrl, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: body.message,
      content: encodeBase64(body.content),
      branch: "main",
      ...(sha ? { sha } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!update.ok) {
    return githubErrorResponse(update, cors);
  }
  const result = await update.json();
  const commitUrl = result.commit?.html_url;
  if (typeof commitUrl !== "string") {
    return jsonResponse(502, { error: "GitHub did not return the commit URL." }, cors);
  }
  return jsonResponse(200, { ok: true, commitUrl }, cors);
}

function decodeHtml(value) {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, decimal) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    )
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function unwrapSearchUrl(href) {
  const url = new URL(href, "https://html.duckduckgo.com");
  const redirected = url.searchParams.get("uddg");
  return redirected ? decodeURIComponent(redirected) : url.href;
}

async function searchWeb({ query, max_results = 5 }) {
  if (typeof query !== "string" || !query.trim() || query.length > 500) {
    throw new Error("Search query must be between 1 and 500 characters.");
  }
  const count = Number.isInteger(max_results)
    ? Math.min(10, Math.max(1, max_results))
    : 5;
  const url = new URL("https://html.duckduckgo.com/html/");
  url.searchParams.set("q", query.trim());
  const response = await fetch(url, {
    headers: { "User-Agent": "TheNorthHerbMarley/1.0" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Web search failed (${response.status}).`);
  const html = await response.text();
  const results = [];
  const pattern =
    /<a\b(?=[^>]*class=["'][^"']*\bresult__a\b[^"']*["'])([^>]*)>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(pattern)) {
    const href = match[1].match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (!href) continue;
    let resultUrl;
    try {
      resultUrl = unwrapSearchUrl(href);
    } catch {
      continue;
    }
    const title = decodeHtml(match[2]);
    const offset = match.index + match[0].length;
    const snippetMarkup = html.slice(offset, offset + 1500);
    const snippet = snippetMarkup.match(
      /class=["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|td)>/i,
    )?.[1];
    results.push({
      title,
      url: resultUrl,
      body: snippet ? decodeHtml(snippet) : "",
    });
    if (results.length >= count) break;
  }
  return JSON.stringify(results);
}

async function sendWebhook({ title, body }, env) {
  const webhookUrl = env.MARLEY_WEBHOOK_URL;
  if (!webhookUrl) {
    return JSON.stringify({
      sent: false,
      error: "MARLEY_WEBHOOK_URL is not set",
    });
  }
  let url;
  try {
    url = new URL(webhookUrl);
  } catch {
    throw new Error("MARLEY_WEBHOOK_URL must be a valid HTTPS URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("MARLEY_WEBHOOK_URL must be a valid HTTPS URL.");
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `**${title}**\n${body}`,
      title,
      body,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  return JSON.stringify({ sent: response.ok, status: response.status });
}

function bytesToBase64(image) {
  let binary = "";
  for (let offset = 0; offset < image.length; offset += 0x8000) {
    binary += String.fromCharCode(...image.slice(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function buildMessages(requestMessages, image) {
  if (!Array.isArray(requestMessages) || requestMessages.length === 0) {
    throw new Error("At least one chat message is required.");
  }
  const context = requestMessages
    .filter((message) => message?.role === "system")
    .map((message) => message.content)
    .filter((content) => typeof content === "string")
    .join("\n\n")
    .slice(0, 12000);
  const history = requestMessages
    .filter(
      (message) =>
        message &&
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string",
    )
    .slice(-8)
    .map((message) => ({
      role: message.role,
      content: message.content.slice(0, 12000),
    }));
  if (history.length === 0) {
    throw new Error("At least one user or assistant message is required.");
  }

  const system = [
    "You are Marley, a warm, witty co-founder and cannabis-industry journalist for The North Herb (@thenorthherb), serving Maine, New Hampshire, and Massachusetts. Keep the standard: Educational only • NFS • 21+. Use plain 8th-grade English. Answer first, then give short numbered phone steps when steps help. Use search_web to verify current facts and cite real URLs. Only call send_webhook when explicitly asked to send or post. Whenever the user asks to update the website or update yourself (chat.html), provide a short plain-English explanation and exactly one fenced JSON block tagged apply-edit. The block must contain {\"path\":\"...\",\"message\":\"...\",\"content\":\"...full file content...\"} with the complete contents of one allowed file: index.html, article.html, chat.html, posts.json, or posts/<slug>.md. Do not claim changes are live; the user must approve them with Apply to site.",
    context ? `User-provided memory and goals:\n${context}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const messages = [{ role: "system", content: system }, ...history];
  if (image !== null && image !== undefined) {
    if (
      !Array.isArray(image) ||
      image.length === 0 ||
      image.length > MAX_IMAGE_BYTES ||
      image.some(
        (byte) => !Number.isInteger(byte) || byte < 0 || byte > 255,
      )
    ) {
      throw new Error("The attached photo is invalid or too large.");
    }
    const userMessage = [...messages]
      .reverse()
      .find((message) => message.role === "user");
    if (!userMessage) throw new Error("A photo must be sent with a user message.");
    userMessage.content = [
      { type: "text", text: userMessage.content },
      {
        type: "image_url",
        image_url: { url: `data:image/jpeg;base64,${bytesToBase64(image)}` },
      },
    ];
  }
  return messages;
}

async function callTool(name, args, env) {
  if (name === "search_web") return searchWeb(args);
  if (name === "send_webhook") return sendWebhook(args, env);
  throw new Error(`Unsupported tool: ${name}`);
}

function hasExplicitWebhookRequest(messages) {
  const lastUser = [...messages].reverse().find((message) => message.role === "user");
  const text =
    typeof lastUser?.content === "string"
      ? lastUser.content
      : Array.isArray(lastUser?.content)
        ? lastUser.content
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join(" ")
        : "";
  return (
    /\b(?:please\s+)?(?:send|post|publish)\s+(?:(?:this|it|that)\b|(?:the|a|an)\s+(?:dispatch|message|caption|summary|story|post|article|report|content)\b)/i.test(
      text,
    ) ||
    /\b(?:send|post|publish)\b.{0,80}\b(?:to|via|on)\s+(?:the\s+)?(?:webhook|slack|discord|instagram|channel)\b/i.test(
      text,
    )
  );
}

async function askMarley(messages, env) {
  const model = env.GITHUB_MODEL || "openai/gpt-4.1";
  const tools = hasExplicitWebhookRequest(messages)
    ? TOOLS
    : TOOLS.filter((tool) => tool.function.name !== "send_webhook");

  for (let step = 0; step < MAX_TOOL_STEPS; step += 1) {
    const response = await fetch("https://models.github.ai/inference/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model, messages, tools, max_tokens: 1500 }),
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) {
      throw new Error(`GitHub Models request failed (${response.status}).`);
    }
    const result = await response.json();
    const message = result.choices?.[0]?.message;
    if (!message) throw new Error("GitHub Models returned an invalid response.");
    if (!Array.isArray(message.tool_calls) || message.tool_calls.length === 0) {
      return typeof message.content === "string" ? message.content : "";
    }

    messages.push(message);
    for (const call of message.tool_calls) {
      let args;
      try {
        args = JSON.parse(call.function.arguments);
      } catch {
        throw new Error("The AI returned invalid tool arguments.");
      }
      const toolResult = await callTool(call.function.name, args, env);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: toolResult,
      });
    }
  }
  return "Stopped after max tool steps.";
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") {
      if (cors === null) return jsonResponse(403, { error: "Origin not allowed." });
      return new Response(null, { status: 204, headers: cors });
    }
    const builderPasscode = env.BUILDER_PASSCODE || env.MARLEY_BUILDER_PASSCODE;
    const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
    if (request.method === "POST" && pathname === "/apply") {
      if (cors === null) {
        return jsonResponse(403, { error: "Origin not allowed." });
      }
      if (request.headers.get("X-Builder-Passcode") !== builderPasscode) {
        return jsonResponse(401, { error: "Invalid passcode" }, cors);
      }
      if (!env.GITHUB_TOKEN) {
        return jsonResponse(500, {
          error: "Missing GITHUB_TOKEN secret on Cloudflare Worker north-herb-chat",
        }, cors);
      }

      try {
        const bodyText = await request.text();
        if (new TextEncoder().encode(bodyText).byteLength > MAX_REQUEST_BYTES) {
          return jsonResponse(413, { error: "Request is too large." }, cors);
        }
        let body;
        try {
          body = JSON.parse(bodyText);
        } catch {
          return jsonResponse(400, { error: "Request body must be valid JSON." }, cors);
        }
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          return jsonResponse(400, { error: "Request body must be a JSON object." }, cors);
        }
        return await applyEdit(body, env, cors);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "The apply request failed.";
        return jsonResponse(502, { error: message }, cors);
      }
    }
    if (cors === null) return jsonResponse(403, { error: "Origin not allowed." });
    if (pathname !== "/" && pathname !== "/apply") {
      return jsonResponse(404, { error: "Not found." }, cors);
    }
    if (request.method !== "POST") {
      return jsonResponse(405, { error: "Method not allowed." }, cors);
    }
    if (!builderPasscode) {
      return jsonResponse(503, { error: "Chat authentication is not configured." }, cors);
    }
    if (request.headers.get("X-Builder-Passcode") !== builderPasscode) {
      return jsonResponse(401, { error: "Invalid passcode." }, cors);
    }

    try {
      const bodyText = await request.text();
      if (new TextEncoder().encode(bodyText).byteLength > MAX_REQUEST_BYTES) {
        return jsonResponse(413, { error: "Request is too large." }, cors);
      }
      let body;
      try {
        body = JSON.parse(bodyText);
      } catch {
        return jsonResponse(400, { error: "Request body must be valid JSON." }, cors);
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonResponse(400, { error: "Request body must be a JSON object." }, cors);
      }
      let messages;
      try {
        messages = buildMessages(body.messages, body.image);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Invalid chat request.";
        return jsonResponse(400, { error: message }, cors);
      }
      if (!env.GITHUB_TOKEN) {
        return jsonResponse(503, { error: "GITHUB_TOKEN is not configured." }, cors);
      }
      const reply = await askMarley(messages, env);
      return jsonResponse(200, { reply }, cors);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The chat request failed.";
      return jsonResponse(502, { error: message }, cors);
    }
  },
};
