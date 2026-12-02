# Multi-language content & URL model

> **Status: APPROVED.** Phase 0 design document for the multi-language URL
> structure refactor. All open questions confirmed; Phase 1+ may proceed.

YouProof is pre-release and today ships a **single-locale (Hungarian)** statically
exported site with **no locale abstraction anywhere**. This document defines the
locale model, URL structure, and cross-cutting strategies (assets, canonical,
hreflang, sitemap, legacy redirects) that let a second language be added **by
editing data only** — never routing, rendering, or redirect *code*.

**Guiding principle:** implement only what `hu` needs today, but never hardcode
that `hu` is the only locale. No `if (locale === 'hu')` in any code path; no
locale-agnostic hardcoded URL segments outside the container dictionary below.
Hardcoding lives only in *data* (the `hu` dictionary entry), never in *code*.

---

## 1. Locale model

The set of supported locales is a **config list**, `['hu']` today. Each locale has:

- a **code** — BCP-47-ish (`hu`, later `en`);
- a **display name** (for future UI — not built now);
- a **container dictionary** (§3).

The config lives in one place, `apps/website/lib/i18n/config.ts`, backed by a
plain-data file `apps/website/lib/i18n/locales.json` so it can also be read by the
legacy-redirect manifest generator (a standalone `.mjs`, see §7). `config.ts` takes
the locale codes from it with `localeCodes` in `packages/content-model`. `DEFAULT_LOCALE`
is not in that file: it comes from the build-time env var of the same name — the
same GitHub Environment variable that drives the Cloudflare apex redirect — so the
default lives in exactly one place across app and infra, and falls back to the
first configured locale (`hu`) in local dev.

---

## 2. URL shape (generalized)

| Content | URL |
|---|---|
| Homepage (per locale) | `/{locale}` |
| Book (series) | `/{locale}/{book-container}/{book-slug}` |
| Chapter | `/{locale}/{book-container}/{book-slug}/{chapter-container}/{chapter-slug}` |
| Article | `/{locale}/{article-container}/{slug}` |
| Newsletter | `/{locale}/{newsletter-container}/{slug}` |
| Landing | `/{locale}/{landing-container}/{slug}` |
| Custom page | `/{locale}/{slug}` — **no container segment** |
| Listing page | `/{locale}/{container}` |
| KB root / type index | `/{locale}/{kb-container}` / `/{locale}/{kb-container}/{type-container}` |
| Definition, theorem | `/{locale}/{kb-container}/{type-container}/{slug}` — flat (§4a) |
| Proof, remark | `…/{owner-slug}/{type-container}/{index}` — nested under the owner, addressed by position (§4a) |
| Site root | `/` → **301 → `/{DEFAULT_LOCALE}`** (§6) |

Parts and sections are **not** in the public URL. Both nonetheless render as
in-page **HTML anchors** and are cross-reference targets — a part on its book's
index page, a section on its item's page — keyed by a locale-dependent **`slug`**
(§4b). Knowledge-base entities have URL shapes of their own, nesting owned types
under their owner and keeping namespaces out of the path (§4a).

Concrete `hu` examples (from §3):

```
/hu
/hu/konyvek/alice-es-bob
/hu/konyvek/alice-es-bob/fejezetek/{chapter-slug}
/hu/cikkek/{slug}
/hu/hirek/{slug}
/hu/landing/{slug}
/hu/{page-slug}
/hu/tudasbazis
/hu/tudasbazis/definiciok
/hu/tudasbazis/definiciok/{definition-slug}
/hu/tudasbazis/tetelek/{theorem-slug}
/hu/tudasbazis/tetelek/{theorem-slug}/bizonyitasok/{proof-index}
/hu/tudasbazis/tetelek/{theorem-slug}/bizonyitasok/{proof-index}/megjegyzesek/{remark-index}
/  → 301 → /hu
```

The full set of shapes is the `UrlKey` union in `lib/i18n/url.ts` — one key per
shape, so a remark gets three (its parent chain differs in length depending on
whether a definition, a theorem or a proof owns it) and each key's segment count
stays exact.

---

## 3. Container dictionary

A per-locale map from a **canonical, language-independent container key** to the
**localized URL segment** for that content type in that locale. This is the single
mechanism that generalizes routing and the manifest generator — nothing like
`konyvek` is hardcoded anywhere outside it.

| canonical key | English (today) | `hu` segment | appears in |
|---|---|---|---|
| `book` | books | **konyvek** | URL |
| `chapter` | chapters | **fejezetek** | URL (nested under its book) |
| `article` | articles | **cikkek** | URL |
| `newsletter` | newsletter | **hirek** | URL |
| `landing` | landing | **landing** *(kept as-is)* | URL |
| `page` | (root) | *(no container)* | — |
| `knowledge-base` | knowledge base | **tudasbazis** | URL (the outer KB segment) |
| `definition` | definitions | **definiciok** | URL + anchor |
| `theorem` | theorems | **tetelek** | URL + anchor |
| `proof` | proofs | **bizonyitasok** | URL + anchor |
| `remark` | remarks | **megjegyzesek** | URL + anchor |
| `term` | terms | **fogalmak** | URL (the glossary index) + anchor |
| `claim` | claims | **allitasok** | anchor only |
| `part` | parts | **reszek** | anchor only |
| `section` | sections | **szakaszok** | anchor only |

`bizonyitasok` and `megjegyzesek` are followed by an **index** rather than a slug:
a proof and a remark are addressed by their 1-based position in the owning node's
`proofs:` / `remarks:` list (§4a). Only the segment after the container differs —
the container segment itself comes from this dictionary like every other.

The last three name a container that is addressed by a **fragment** rather than by
a path, so they never appear in a URL. They live in the same dictionary anyway,
for two reasons: they are the same words — an anchor segment and a URL segment for
one concept must not be able to drift apart (§4b) — and being here reserves them
against a colliding custom-page slug (§9).

Data shape (`locales.json`):

```json
{
  "locales": {
    "hu": {
      "displayName": "Magyar",
      "containers": {
        "book": "konyvek",
        "chapter": "fejezetek",
        "article": "cikkek",
        "newsletter": "hirek",
        "landing": "landing",
        "knowledge-base": "tudasbazis",
        "definition": "definiciok",
        "theorem": "tetelek",
        "proof": "bizonyitasok",
        "remark": "megjegyzesek",
        "term": "fogalmak",
        "claim": "allitasok",
        "part": "reszek",
        "section": "szakaszok"
      }
    }
  }
}
```

Each locale entry carries more than its containers — the display and brand
strings, the UI `labels` dictionary for text that belongs to no content object,
and `sitemapGroups` (§7). `lib/i18n/config.ts` is the typed reader.

`page` has no entry (routes at `/{locale}/{slug}`). The app exposes
`getContainerSegment(locale, key)` and the inverse `resolveContainerKey(locale,
segment)`; all URL construction goes through `buildLocalizedUrl(locale,
contentTypeKey, ...slugPath)`.

A third reader, `isRoutableAtRoot(key)`, says which keys may be the **first**
segment after the locale. It is what makes `/hu/definiciok` a 404 rather than the
definitions index: the per-type KB segments are reserved and localized, but they
are addressed only nested inside `tudasbazis`. Both it and the anchor
classification are exhaustive `Record<ContainerKey, …>` tables, so adding a
container key without classifying it is a compile error rather than a silently
mis-routed path.

---

## 4. Content identity across languages *(design-only — not built now)*

The same conceptual entity (e.g. "the cryptography book") will be represented as
**one YAML file per locale**, sharing a **language-independent identifier**.

- `name` (kebab-case) is that language-independent ID. It is unchanged by this
  work and remains what internal cross-references resolve against.
- `slug` is the **locale-specific URL segment**, newly split out from `name`
  (today they happen to be equal for every file).
- Future per-locale grouping (mapping the `hu` and `en` files of the same entity)
  will key off `name`. **No grouping mechanism is built now** — there is only one
  locale's worth of files.
- **Cross-reference resolution** stays within the *same locale* as the
  referencing document by default. Cross-locale reference resolution is a
  non-goal (design-only).

### 4a. Addendum — knowledge-base entities

KB entity types are `definition`, `theorem`, `proof`, `remark`, plus `namespace`
(a grouping node). **There are no `lemmas`.**

All four entity types are **addressable** and carry `locale`. A definition and a
theorem carry a `slug` too; a proof and a remark have none, and are addressed by
their **1-based position** in the owning node's `proofs:` / `remarks:` list. Their
URLs are deliberately **independent of namespace position** — namespaces are
expected to be reorganized, and a node's URL must not move when that happens — so a
definition or theorem sits at a flat path and a proof or remark nests under the node
that owns it. `lib/i18n/url.ts` is the single constructor for all of them.

An entity is *also* rendered inline inside a chapter, via `embed` content
blocks. That gives it two addresses, and which one a cross-reference resolves to
depends on the **rendering context**, not on the target: a reference rendered on a
chapter page resolves to the in-chapter anchor, and the same reference on a
knowledge-base page resolves to the target's own page. Both are resolved at build
time in `lib/content/graph.ts`, as the `href` and `kbHref` of each link of a resolved
reference (`RefLinkSegment` in `lib/content/types.ts`).

`namespace` is the one type with **`locale` only, no `slug`**. It is not
materialized as a routed node and has no anchor; it exists solely as a slash-joined
path string built from the `name` of each `namespace.yaml` down the directory chain
(`/szamelmeleti-alapok/modularis-aritmetika`), which groups entities and appears in
no cross-reference.

It does reach one public URL, though not a page one: a knowledge-base figure is
served from `/content/knowledge-base/{namespace}/{type}/figures/…`, so the namespace
is a directory segment there. That is the one respect in which reorganizing a
namespace is not free — a node's page URL and anchors are unaffected, but its figure
asset URLs move. Harmless in practice, since assets are re-synced and re-referenced
on every build and nothing outside the build links them, and consistent with §5:
asset URLs are locale-independent and separate from the page URL model.

### 4b. Addendum — parts and sections (localized anchor slugs)

Neither a `part` nor a `section` has a routed URL — a part is flattened out of
chapter URLs, and a section is one heading inside its chapter or standalone item.
Both are nonetheless **addressable by anchor**: a part on its book's index page, a
section on its item's page, and both are cross-reference targets.

Both therefore carry **`locale` and `slug`**. The `slug` — not `name` — is what
appears in the anchor, so a fragment reads in the page's language; `name` stays the
language-independent internal ID that cross-references resolve against. See
[§9](#9-identifier-rules--names-and-slugs) for the anchor shape.

### 4c. Reference display templates are per locale

The link text of a cross-reference is part of a sentence in its file's language, so
the templates that produce it are locale data in the content repo, one collection per
locale at `content/display-templates/display-templates.<locale>.yaml`.
`loadDisplayTemplateCollections` in `lib/content/loader.ts` reads the collection of
every configured locale, and a locale without a file has no templates. A reference
names a template of the locale of the file it is written in. Two rules follow:

- Each locale has its own set of templates, because what a template has to express
  depends on the language. Two locales may use the same name for the same shape, and
  nothing requires them to.
- Translating a content file means choosing its references' templates again, not only
  translating its text. The same goes for a term's words: a term's `variants` are in
  the language of its file, so a translated file declares the variants its own
  references need, and a reference's `variant` names one of them. Variant keys aren't
  shared between locales the way term keys are.

The case keys a template inflects a label with (`base`, `suffix`, `inflect`) come from
the label registry, `lib/i18n/labels.json`, which `lib/i18n/labels.ts` checks with
`validateLabelRegistry` from `packages/content-model` when it loads. The registry holds
each locale's words for the knowledge-base entity types and for a claim, the claim
nouns a `claim-label` names. A locale's `cases` is the vocabulary of case keys, one list
for labels and terms: a label variant in the registry and a term variant may define
only keys their locale declares, and each defines just the cases its references use.
The load-time check of a template accepts a case key that any locale declares. When a
reference resolves, the case must exist on the label it renders: the entity's or
claim's label variant in the target's locale, or the term's variant. Otherwise the
build fails on that reference.

`the` answers from the `definite-articles` ruleset of the template's locale, which is
the locale of the collection the template is in and of the file that holds the
reference. The rulesets are content: one file per ruleset and locale at
`content/rulesets/{ruleset-name}.{locale}.yaml` in the content repo, read by
`loadRulesetCollections` in `lib/content/loader.ts`. The Hungarian ruleset holds the
number rules and the first-letter rules, and has no catch-all, so a string none of its
rules matches fails the build. A ruleset for a language with one article can be a
single `{ if: always, then: … }` rule.
[Content site & static generation](content-site-and-static-generation.md#display-templates)
describes the rule format.

So besides its `locales.json` entry, a new locale needs an entry in the label registry,
with a word for every label type, and a collection file in the content repo before its
references render. If any of its templates calls `the`, it also needs a
`definite-articles` ruleset, or the build fails. The engine needs no change unless the
locale needs a builtin it lacks. The builtins are code in
`packages/display-templates`; what `the` answers in each locale is data.
[Content site & static generation](content-site-and-static-generation.md#references)
describes the reference and template formats.

### Field summary

| category | types | `locale` | `slug` |
|---|---|---|---|
| Addressable (own URL) | `book`, `chapter`, `article`, `newsletter`, `landing`, `page`, `definition`, `theorem` | ✔ | ✔ (URL segment) |
| Addressable by position (own URL) | `proof`, `remark` | ✔ | — (the last URL segment is the index in the owner's list) |
| Anchored (no URL, in-page anchor) | `part`, `section`, `claim` block, `terms` entry | ✔ (the entity's; a claim/term takes its owner's) | ✔ (anchor segment) |
| Structural (no URL, no anchor) | `namespace` | ✔ | — |

---

## 5. Image asset strategy

Asset URLs are **locale-independent** and must stay so. Today image `src`s are
built at content-load time as `/content/{...}` paths (served from
`public/content/...`) and are **never** run through URL localization. The `/hu/`
prefix does **not** apply to assets: a figure referenced from any locale's page
resolves to the same `/content/{content-id}/{filename}` URL.

**Invariant:** asset URLs must never pass through `buildLocalizedUrl`. A
regression test asserts this.

---

## 6. Root redirect `/` → `/{DEFAULT_LOCALE}`

Two complementary layers, both a plain `DEFAULT_LOCALE`-based 301 with **no
Accept-Language / geo-IP logic** (explicit non-goal):

1. **Deployed environments (edge):** a Cloudflare zone dynamic-redirect rule
   (in `infra/cloudflare/terraform/zone/redirects.tf`, alongside the existing
   www→apex ruleset) matching `path eq "/"` on the `youproof.org` zone → **302**
   `/hu`. Fires at the edge before R2, so it wins in staging/production. This is
   the intended seam to **later** be replaced by a geo/preference-cookie aware
   auto-redirect worker — out of scope here. It is a **302 (temporary)**, not a
   301: the root's target is a *current default*, not permanent, so it must not
   be cached indefinitely (a 301 would stop a future locale-negotiation worker
   from running for return visitors). The www→apex and `.html`-strip rules stay
   301 (true canonicalizations). SEO is unaffected — per-page canonical +
   hreflang + `x-default` already point search engines at `/{locale}`.
2. **Local dev / non-Cloudflare serving of `out/`:** a build-time static fallback
   — a minimal root `app/page.tsx` emitting `<meta http-equiv="refresh">` +
   `<link rel="canonical" href="/hu">`, producing `out/index.html`.

The two do not conflict (edge rule wins where present; static file covers the rest).

There is **no legacy un-prefixed-path back-compat concern** on `.org`: the site is
pre-release, so `/hu/...` is how every path is generated from day one.

---

## 7. canonical & hreflang

Emitted per page via a shared head-builder utility (no per-page metadata exists
today):

- `<link rel="canonical" href="{self URL}">` — self-referencing.
- `<link rel="alternate" hreflang="{locale}" href="{that locale's URL}">` for
  **every locale that actually has a published version of this content item**
  (today: just `hu`).
- `<link rel="alternate" hreflang="x-default" href="{DEFAULT_LOCALE URL}">`.

Driven by **actual per-locale content availability**, not the static locale list,
so it is correct the moment a second locale exists — no code change.

### Sitemap

`app/sitemap.ts` is the **one enumerator** of the site's public URLs across all
locales (via `buildLocalizedUrl`), keeping the published-gating and the
landing-exclusion. Each entry carries hreflang alternates via Next's
`MetadataRoute.Sitemap` per-entry `alternates.languages` field, driven by the
**same availability logic as the hreflang head tags**, plus a per-item `lastmod`
from the source file's last commit date. Today: `/hu/...` URLs, each with a single
`hu` alternate.

That single `<urlset>` is then **split by a postbuild step** —
`scripts/split-sitemap.mjs` — into one child sitemap per URL group, with
`out/sitemap.xml` rewritten as the `<sitemapindex>` that lists them. Next cannot
express an index through its metadata convention (`generateSitemaps` emits
per-id files with no index at all), so splitting the file it produced is what lets
both exist: one place decides which URLs are public, another decides how they are
packaged for crawlers, and `robots.txt` still points at `/sitemap.xml`.

Grouping is derived from each URL's **own** locale's container dictionary, so
nothing in the splitter knows a Hungarian word. Outside the knowledge base a URL
groups with the container it opens with (a chapter lists with its book); inside it
with its **deepest** container, which is the type whose index page lists it (a
proof groups with proofs, not with the theorem it proves). Anything with no
container of its own — the home page, the knowledge-base root, the standalone
pages — groups as `page`, whose file name comes from the `sitemapGroups` block
rather than from `containers`. A group may also be held **out** of the index
(`landing` is), and a URL shape no rule matches is a hard error rather than a
silent drop. On `hu` today the index lists eight children:
`sitemap-konyvek/hirek/oldalak/definiciok/tetelek/bizonyitasok/megjegyzesek/fogalmak.xml`.
A second locale gets its own files, named in its own words.

### Legacy redirect manifest (youproof.hu → youproof.org)

The manifest generator takes the target **locale as an explicit parameter**
(`--locale`/env, wired per Worker environment via Terraform/CI — `youproof.hu`
→ `hu`) and derives the `.org` path prefix + container segments from the **same
`locales.json`** as the app. Targets become `/{locale}/{localized-container}/
{slug}` (e.g. `youproof.hu/kriptografia` → `youproof.org/hu/konyvek/alice-es-bob`),
using the content's `slug`. The `.hu` **root** now redirects to `/hu` on `.org`
(behavior change from `/` → `/`, see open question below). Worker runtime routing
is unchanged.

---

## 7a. Per-locale `<html lang>` — post-build rewrite + live guard

In the App Router the root `<html>` (in `app/layout.tsx`) sits **above** the
`[locale]` segment and cannot read the locale param, and static export has no
middleware — so the root layout can only emit a single static `lang`
(`DEFAULT_LOCALE`). That is correct for the root redirect page and all
default-locale pages, but a `/{other-locale}/…` page would wrongly inherit the
default `lang`. This is handled in two parts (both data-driven — a new locale
needs no code change):

1. **Fix — post-build rewrite** (`apps/website/scripts/set-html-lang.mjs`, wired as
   `postbuild`). After the export, it rewrites `<html lang>` in every `out/**.html`
   to the `htmlLang` of the locale in that file's path (first path segment ∈
   configured locales, else the default). A no-op for the current hu-only output;
   correct-by-construction the moment other-locale content exists.
2. **Guard — live verification in the quality gate.** The post-deploy crawler
   (`tools/smoke-tests`) fetches each live page and asserts its `<html lang>`
   matches the locale in its URL path; a mismatch is a **fatal** `langErrors`
   finding → the crawler suite fails → `overall: fail` in the report artifact →
   the production `pr-gate` finds no passing artifact and **blocks the production
   promotion**. So a wrong `lang` cannot reach production. (Verifying on the live
   staging site — not a local build artifact — is deliberate: it exercises the
   actually-served HTML through R2 + the CDN.)

The crawler also **starts at `/{DEFAULT_LOCALE}`** (not `/`), since every page is
locale-prefixed and the bare root only redirects (static stub now; edge 302 once
the zone rule ships) — starting at `/` would traverse nothing.

---

## 8. Non-goals (this phase)

- No language switcher UI beyond an optional disabled placeholder.
- No browser-language or geo-IP redirect.
- No `en` content or translation tooling.
- No cross-locale cross-reference resolution logic (design-only, §4).
- No shared schema package or Zod validator for the content model. Fields are added
  to the existing per-repo types with a lightweight URL-safety check in the existing
  loader, and mirrored by hand in the editor with a pointer comment.

  Two parts are shared already, as workspace packages consumed from source:

  - `@youproof.org/display-templates` (`packages/display-templates`), the reference
    display template engine: the expression language and its builtins, the template
    checks, list resolution, the segment helpers, the collection reader, the
    `references` list reader, the inline token grammar with its entity decoding and
    sentence-start rule, the template context of each target type and the resolution
    of a reference to segments.
  - `@youproof.org/content-model` (`packages/content-model`), content addressing,
    labels and structure: the fully qualified name grammar, the parsed reference
    target, the label registry types, check and lookups, the locale list
    reader, and the chapter, section and entity numbering and reading order over a
    plain-data outline of the content.
    `locales.json` and `labels.json` stay in `apps/website/lib/i18n` as data.

  Both are pure functions over parsed data with no third-party runtime dependencies.
  A third package, `@youproof.org/content-checker` (`packages/content-checker`),
  bundles the two with `locales.json` and js-yaml into one committed file,
  `content-checker.mjs`, that the content repo's `scripts/check-refs.mjs` runs to apply
  the build's reference and template checks without building the site.
  The website uses them today. They are packages so that the site and the editor
  read and render references with one implementation: the editor will show each
  reference as it renders on the site, and a second implementation would drift from
  the first. The editor doesn't bundle them yet.

---

## 9. Identifier rules — names and slugs

The real constraint is: **no two pages may resolve to the same URL, no two nodes on
one page may share an anchor, and no reference may be ambiguous.** The uniqueness
scope therefore follows the address shape, not a blanket "per-type" rule.

`name` and `slug` are two *separate* namespaces with the **same scopes**, differing
only in that a slug is unique **per locale** (a future `en` file may reuse an `hu`
slug) while a name is unique **across locales** (it is the same id in every
language). Each scope is the identifier's position in the cross-reference grammar:
what disambiguates a reference is what disambiguates the identifier. The
author-facing statement of the same rules lives in the content repo's
`docs/content-model.md`; enforcement is `validateIdentifiers` in
`lib/content/graph.ts`.

### Character rule

One pattern for every name and every slug: `^[a-z0-9]+(?:-[a-z0-9]+)*$`.

What has to hold is *no `.`, no `/`, no `:`* — `.` separates the segments of the
reference and anchor grammars, `/` separates URL segments, `:` marks an external
target. The full kebab pattern costs nothing more and keeps names and slugs the
same shape of string, differing only in language.

### Uniqueness scopes

| type | unique within… | why |
|---|---|---|
| `book` | all books | URL `/{loc}/konyvek/{slug}` |
| `article` | all articles | URL `/{loc}/cikkek/{slug}` |
| `newsletter` | all newsletters | URL `/{loc}/hirek/{slug}` |
| `landing` | all landings | URL `/{loc}/landing/{slug}` |
| `page` | all pages **+ not equal to any container segment** | URL `/{loc}/{slug}` sits at the locale root next to `konyvek`/`cikkek`/… |
| `part` | its **parent book** | anchor `reszek.{slug}` on the book index page |
| `chapter` | its **parent book** (not globally) | URL `/{loc}/konyvek/{book}/fejezetek/{slug}` |
| `section` | its **parent chapter** or standalone item | anchor `szakaszok.{slug}` |
| `definition` | all definitions | URL `/{loc}/tudasbazis/definiciok/{slug}` — flat, so the slug carries no namespace |
| `theorem` | all theorems | URL `/{loc}/tudasbazis/tetelek/{slug}` |
| `proof` (name only) | its **owning theorem** | no slug — the URL segment is its index in the theorem's `proofs:` list |
| `remark` (name only) | its **owning** definition / theorem / proof | likewise, indexed under its owner |
| `claim` | its owning definition / theorem / remark | anchor `…allitasok.{slug}` |
| `terms` entry | its owning node | anchor `…fogalmak.{slug}` |
| `namespace` (name only) | its parent namespace | appears in no URL, anchor or reference |

### Examples

**Allowed** (no collision):

- A book slug `alice-es-bob` (`/hu/konyvek/alice-es-bob`) and an article slug
  `alice-es-bob` (`/hu/cikkek/alice-es-bob`) coexist — different container
  segments → different URLs.
- Two different books each have a chapter with slug `bevezetes`
  (`/hu/konyvek/book-a/fejezetek/bevezetes` and
  `/hu/konyvek/book-b/fejezetek/bevezetes`) — the parent book segment
  disambiguates.
- Two different chapters each contain a section with slug `attekintes`
  (`…/fejezetek/ch-1#szakaszok.attekintes` and
  `…/fejezetek/ch-2#szakaszok.attekintes`) — the anchor is page-scoped.
- A definition and a theorem both slugged `gyuru` —
  `/hu/tudasbazis/definiciok/gyuru` and `/hu/tudasbazis/tetelek/gyuru`.
- A claim and a term on the same node both slugged `nullelem` —
  `#…allitasok.nullelem` and `#…fogalmak.nullelem`.
- The `hu` book slug `alice-es-bob` and a future `en` book slug `alice-and-bob`
  are independent — slug uniqueness is per-locale.

**Rejected** (validator fails the build):

- Two published articles in `hu` both with slug `pi-nap` — same URL
  `/hu/cikkek/pi-nap`.
- A custom page with slug `konyvek` — collides with the `book` container segment
  at the locale root (`/hu/konyvek`). This is the multi-locale generalization of
  today's `RESERVED_SLUGS` guard, and the reserved set is **every** segment in the
  locale's container dictionary (§3) — so it covers the knowledge-base segments
  `tudasbazis`, `definiciok`, `tetelek`, `bizonyitasok`, `megjegyzesek` and
  `fogalmak`, and the anchor-only `allitasok`, `szakaszok` and `reszek`, even
  though nothing but `tudasbazis` among them may start a path.
- Two chapters **in the same book** both with slug `bevezetes`.
- Two sections **in the same chapter** both with slug `attekintes` — duplicate
  in-page anchor.
- Two theorems both listing a proof named `gyuru-bizonyitas`. The scope above
  would allow it, but a `proofs:` entry is a bare name and a proof file does not
  name its theorem, so one name can only ever resolve to one owner.
- Any name or slug containing a `.` — it would split into two grammar segments.

---

## 10. Confirmed decisions

- **`.hu` root redirect target** — the legacy `.hu` root redirects to `/hu` on
  `.org` (manifest generator emits `/` → `/hu`). ✅ confirmed.
- **Container word `landing`** — kept English (`landing`); no Hungarian word.
  ✅ confirmed.
- **Name and slug uniqueness scope** — per §9 above. ✅ confirmed.
