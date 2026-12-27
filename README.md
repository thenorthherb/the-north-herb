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

To enable automatic deployments, add these **GitHub repository secrets** under
Settings → Secrets and variables → Actions:

- `CLOUDFLARE_API_TOKEN` — Cloudflare API token with permission to edit Workers.
- `CLOUDFLARE_ACCOUNT_ID` — Cloudflare account ID that owns the Worker.

The workflow deploys when `worker/**` changes on `main`, or when manually
started from the Actions tab.

Set these **Worker secrets** in Cloudflare from the `worker/` directory. They
are separate from GitHub repository secrets and are used by the running Worker:

```sh
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put MARLEY_BUILDER_PASSCODE
```

`MARLEY_WEBHOOK_URL` is optional; set it only if webhook delivery is needed:

```sh
npx wrangler secret put MARLEY_WEBHOOK_URL
```

`ALLOWED_ORIGINS` and `GITHUB_MODEL` are configured in `worker/wrangler.toml`.
Add any custom website origin to `ALLOWED_ORIGINS` before deploying. If the
Cloudflare account's `workers.dev` hostname differs from the one in `chat.html`,
update the `ENDPOINT` constant there to the deployed Worker URL. After adding
the Worker secrets once, deployments preserve them; the GitHub Actions workflow
does not expose or set their values.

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
