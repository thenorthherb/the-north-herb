# The North Herb

Daily Northeast cannabis culture magazine covering Maine, New Hampshire, and Massachusetts (**Educational only • NFS • 21+**).

This repository holds the lightweight static website built with plain HTML, CSS, vanilla JavaScript, and Markdown articles for free hosting on GitHub Pages or Cloudflare Pages.

## Visual Style & Sections
* **Palette:** Warm cream page background, deep forest green headers and accents, and muted gold dividers and tags.
* **Categories:** `News`, `Genetics`, and `Guides`.
* **State tags:** `Maine`, `New Hampshire`, and `Mass`.

## Planned Structure
* `index.html` — Archive page with combined category and state filters
* `article.html` — Reusable mobile-first editorial article layout
* `styles.css` — Shared styling
* `posts.json` — Post index (`title`, `date`, `category`, `state`, `summary`, `url`)
* `posts/` — Individual article files written in Markdown (`.md`)
* `worker/` — Cloudflare Worker backend for the Marley chat page

## Marley Chat Backend

`chat.html` calls the `north-herb-chat` Cloudflare Worker. Its source is in
`worker/`; it uses GitHub Models, DuckDuckGo HTML search, and an optional
outbound webhook. The browser passcode is checked by the Worker, and API
credentials stay in Cloudflare Worker secrets.

From the `worker/` directory, set the secrets in the Cloudflare account that
hosts the existing chat endpoint:

```sh
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put BUILDER_PASSCODE
npx wrangler deploy
```

If webhook delivery is needed, also run:

```sh
npx wrangler secret put MARLEY_WEBHOOK_URL
```

Otherwise omit that secret.
`ALLOWED_ORIGINS` and `GITHUB_MODEL` are configured in `worker/wrangler.toml`.
Add any custom website origin to `ALLOWED_ORIGINS` before deploying. If the
Cloudflare account's `workers.dev` hostname differs from the one in `chat.html`,
update the `ENDPOINT` constant there to the deployed Worker URL.

Run the Worker tests with `node --test src/index.test.mjs` from `worker/`.

## Adding a New Post
1. Create a new `.md` file inside `posts/` with `title`, `date`, `category`, and `state` front matter at the top.
2. Add a matching entry (`title`, `date`, `category`, `state`, `summary`, `url`) to `posts.json`.
3. Commit and push to update the live site automatically.

## Contributing
Check the open `good first issue` ticket in the **Issues** tab and comment or email before opening a pull request so two people do not duplicate the same section. Initial contributions are unpaid with full site and GitHub credit, with potential paid freelance work as future features roll out.

* **Instagram:** `@thenorthherb`
* **Credit:** Founded by Ryan — CEO, The North Herb
* **Notice:** Educational only • NFS • 21+
