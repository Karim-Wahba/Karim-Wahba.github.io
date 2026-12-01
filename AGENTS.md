# AGENTS.md

Personal academic site for Karim Wahba — <https://karim-wahba.github.io>. Built on the
al-folio v1.x starter, deployed to GitHub Pages by `.github/workflows/deploy.yml` on every
push to `main`.

This file is for coding agents working in this repo. `.github/copilot-instructions.md`
describes the *upstream starter*; most of it is about contributing to al-folio itself and
does not apply to this fork.

## Layout

| Path | What it is |
| --- | --- |
| `_pages/about.md` | the landing page; front matter drives the social card |
| `_bibliography/papers.bib` | every publication; `selected = {true}` surfaces it on the landing page |
| `_news/` | the news list on the landing page, one file per item |
| `_data/socials.yml` | contact + profile links, including `scholar_userid` |
| `wish/` | the WISH project page — hand-written static HTML, **not** Jekyll-rendered |
| `_includes/metadata.liquid` | local override of a gem-owned file, see below |
| `_config.yml` | site config; SEO and card switches live around lines 110–115 |

Layouts, includes and Sass come from versioned gems (`al_folio_core` and friends, pinned in
`Gemfile`). A file in `_includes/` or `_layouts/` here is an *override* that shadows the
gem's copy.

## Social cards — check these on every content change

Both the landing page and `wish/` publish Open Graph and Twitter card metadata. These are
easy to break silently: nothing errors, the card just renders wrong days later when someone
shares the link. After changing a title, a description, or an image, re-check:

- **Title**, 30–60 characters. The landing page's card title comes from `og_title` in
  `_pages/about.md` front matter, *not* from `title`, so the card can read well without
  renaming the navbar entry. `wish/index.html` sets `og:title` and `twitter:title` directly,
  and deliberately keeps a longer `<title>` — that one is for search results, not for cards.
- **Description**, 55–200 characters. The landing page inherits `description` from
  `_config.yml`, which is also the site-wide `<meta name="description">`. Shortening it for a
  card costs search-result text; keep it inside both ranges.
- **Image**, 1200×630 (1.91:1), under 1 MB. `assets/img/og-image.png` for the site,
  `wish/static/images/og.jpg` for the project page. Both are generated from source images in
  the repo, so they can be rebuilt. Keep them JPG or PNG: X does not render WebP cards.
- **`twitter:card`** must be `summary_large_image` whenever an image exists. The gem hardcodes
  `summary`; that is one of the reasons `_includes/metadata.liquid` is overridden here.

Validate with <https://socialsharepreview.com/>. It only reads public URLs, so it runs
*after* a push — build locally first if the change touches Liquid. One known false positive:
it reports "no Twitter Card image" unless the deprecated `twitter:image:src` is present, so
both pages emit it alongside the correct `twitter:image`.

Scrapers cache hard. After deploying a card change, force a re-scrape at
<https://developers.facebook.com/tools/debug/> and <https://www.linkedin.com/post-inspector/>.

## When a paper's status changes

A preprint becoming a published paper touches four places. Changing one and not the rest is
the usual mistake:

1. `_bibliography/papers.bib` — `journal`, `abbr`, and the `arxiv` / `eprint` fields.
2. `wish/index.html` (or the matching project page) — the header link buttons *and* the
   BibTeX block near the bottom, which is a hand-maintained copy of the `.bib` entry.
3. `_news/` — a dated entry.
4. The card title and description, per the section above.

## Overriding gem files

`_includes/metadata.liquid` is a copy of `al_folio_core`'s file with local edits
(`summary_large_image`, the `card_title` capture, `twitter:image:src`, and an `x_username`
lookup that reads `_data/socials.yml` because the gem looks for it in `site.x_username`,
where it never is). Overrides go stale when the gem is bumped. After changing a gem version
in `Gemfile`, run:

```sh
bundle exec al-folio upgrade overrides audit
bundle exec al-folio upgrade overrides diff _includes/metadata.liquid
```

The override also carries a fix the gem lacks: the schema.org block interpolated
`site.description` into a JSON string unescaped. That value is a folded YAML scalar (`>`),
so it ends in a newline, and a raw newline inside a JSON string made Google discard the
entire JSON-LD block. It is piped through `strip` here. If you touch that block, re-validate
with <https://search.google.com/test/rich-results> — nothing in the build warns about
malformed JSON-LD.

Prefer a `_config.yml` setting or front matter over a new override. Copying a 250-line gem
file to change two lines is a real cost — only do it when the theme exposes no knob.

## Checking work without a full build

The gems are not installed in every environment. Two useful fallbacks:

- Liquid output: `gem install --user-install liquid`, then parse `_includes/metadata.liquid`
  in strict mode and render it against `_config.yml` and the page's front matter. This
  catches syntax errors and shows the real tag lengths. Jekyll-only filters (`jsonify`,
  `relative_url`) render empty under bare Liquid — do not read that as a bug, but you can
  register stubs for them to parse the JSON-LD block and confirm it is valid JSON.
- Anything already deployed: `curl` the live URL and grep the `<head>`. Faster than guessing
  whether a change shipped.

`wish/` is static, so its metadata can be read straight from the file.
