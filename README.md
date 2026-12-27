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

## Adding a New Post
1. Create a new `.md` file inside `posts/` with `title`, `date`, `category`, and `state` front matter at the top.
2. Add a matching entry (`title`, `date`, `category`, `state`, `summary`, `url`) to `posts.json`.
3. Commit and push to update the live site automatically.

## Contributing
Check the open `good first issue` ticket in the **Issues** tab and comment or email before opening a pull request so two people do not duplicate the same section. Initial contributions are unpaid with full site and GitHub credit, with potential paid freelance work as future features roll out.

* **Instagram:** `@thenorthherb`
* **Credit:** Founded by Ryan — CEO, The North Herb
* **Notice:** Educational only • NFS • 21+
