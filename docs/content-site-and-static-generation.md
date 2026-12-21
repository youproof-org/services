# Content site & static generation (`youproof.org`)

The `youproof.org` site (`apps/website`) is a Next.js **static export**: the
build produces a directory of static `.html` files and assets in `out/`, which
is uploaded to an R2 bucket and served through the CDN (see
[CDN & R2](cdn-and-r2.md)). There is no server runtime — no Worker on this zone.

## Static export configuration

- `next.config.ts`: `output: 'export'`, `images: { unoptimized: true }`, output
  directory `out/`.
- Build env vars:
  - `CONTENT_DIR` — path to the content repo's `content/` subdir (the same var
    the [worker manifest generator](migration-worker.md#the-migration-manifest-generated-from-content)
    reads).
  - `SITE_ENV` — `staging` | `production`, controls [what is
    indexable](#what-is-indexable) **and** the
    [knowledge-base page set](#knowledge-base-pages): unset (local dev) exports a
    page for every entity, `staging`/`production` only for those whose embedding
    chapter is published.
  - `NEXT_PUBLIC_GA_MEASUREMENT_ID` — GA4 measurement id for this environment's
    property, inlined into the bundle at build time. Empty disables analytics and
    the consent banner entirely (see [analytics & consent](analytics-and-consent.md)).
- The build runner needs **TeX Live** (`pdflatex` + `dvisvgm`) for figure
  compilation.
- Analytics never appears in the exported **HTML** — the measurement id and the
  consent components are inlined into the JS chunks, and no markup references
  `googletagmanager.com` (that is what makes "GA4 cannot load before consent"
  checkable, and `scripts/check-analytics-build.mjs` enforces it). Grepping `out/`
  for `gtag` will find nothing in the pages.

<a id="rsc-payload"></a>
### The RSC payload is served as an external file

Next.js inlines every App Router page's **RSC (Flight) hydration payload** as a run
of `<script>self.__next_f.push(…)</script>` tags after the footer. It scales with the
serialized React tree, and it carries a chapter's content a second time, formula
sources included, so it was most of every chapter file. Ahrefs flags a page whose
HTML is over 2 MiB, on the reasoning that Googlebot reads only the first 2 MB of a
file ([Googlebot docs](https://developers.google.com/search/docs/crawling-indexing/googlebot)).
Next 15.5 has no option to stop inlining the payload, so the postbuild
`scripts/externalize-flight.mjs` moves it out of every exported page:

```html
<!-- before -->
<script src="/_next/static/chunks/webpack-….js" id="_R_" async=""></script>
<script>(self.__next_f=self.__next_f||[]).push([0])</script>
<script>self.__next_f.push([1,"1:\"$Sreact.fragment\"\n…"])</script>
…
</body></html>

<!-- after -->
<script src="/_next/static/chunks/webpack-….js" id="_R_" async=""></script>
<script src="/_next/static/flight/<hash>.js"></script>
</body></html>
```

- **The file holds the same statements, byte for byte, in the same order**, one per
  line. Nothing is decoded or re-encoded; only the `<script>` wrappers change.
- **It's named by a hash of its content**, so a cached copy can never pair a new page
  with an old payload.
- **Why a classic script works.** The client feeds every entry pushed onto the global
  `self.__next_f` into the stream React hydrates from, and closes that stream at
  `DOMContentLoaded` (`next/dist/client/app-index.js`). A `<script src>` that isn't
  `async`, `defer`, or a module blocks the parser, so it runs before that event,
  exactly like the inline scripts it replaces. A `fetch` of the page's `.txt` would
  resolve too late.
- **The `.txt` files stay.** Next.js writes them beside the pages for client-side
  navigation, and nothing about that changes.
- On a local export, the rewrite took the total HTML from 65.7 MiB to 21.2 MiB.

**What the rewrite assumes, and how each assumption is checked.** It relies on how
Next.js emits the payload, so it checks the shape of every page and stops the build
with the page and the broken assumption named. It plans every page before writing
any, so a failure leaves the export untouched.

| assumption | checked by |
|---|---|
| exactly one `(self.__next_f=self.__next_f\|\|[]).push([0])` init script | `externalize-flight.mjs`: fails on zero or several |
| the pushes form one contiguous block ending at `</body></html>` | `externalize-flight.mjs`: fails on any other markup inside the block, or any `__next_f` before it |
| each push argument is a JSON array starting with a number | `externalize-flight.mjs`: parses every argument |
| the payload is complete: nothing is lost or reordered | `check-flight.mjs`: decodes each page's external file's `[1, …]` chunks and compares them with the page's `.txt` |

`check-flight.mjs` also checks that no inline `__next_f` script is left, and that each
page loads exactly one flight file, which exists and is named by its hash. `404.html`
is the one page Next.js writes no `.txt` for, so it gets every check except the
comparison. Any other page without a `.txt` fails. The shape rules and the decoder are
pure functions in `scripts/lib/flight.mjs`, unit-tested in `test/flight.test.mjs`,
and `e2e/flight.test.ts` checks in Chromium that the rewritten pages still hydrate.

**Order in `postbuild`.** `check-anchors.mjs` reads hrefs out of the inline payload,
and `check-deferred-panels.mjs` and `check-structured-data.mjs` strip `<script>`
elements to tell markup from payload. `check-analytics-build.mjs` scans each whole
`.html` file for `googletagmanager.com` and the banner class, which included the
inline payload. So every existing check runs first, then `externalize-flight.mjs`,
then `check-flight.mjs` and `check-page-size.mjs`.

**Re-running `postbuild` on an export it already rewrote fails.** The rewrite finds
no init script and says so. Rebuild with `pnpm build` instead, which writes a fresh
`out/`.

**On the CDN**, the flight files are ordinary `.js` assets. The zone's asset rules for
the transform and the cache match by extension, not by path (`asset_extensions` in
`infra/cloudflare/terraform/zone/locals.tf`), so `/_next/static/flight/` gets the
same long TTL as Next's own chunks ([cache rules](cdn-and-r2.md#cache-rules)).
`aws s3 sync --delete` in the deploy removes an earlier deploy's flight files, as it
does any object that's no longer in `out/`. The non-production `X-Robots-Tag` rule
matches by host, so it covers them too.

<a id="size-gate"></a>
### Size gate

`scripts/check-page-size.mjs` fails the build if any exported HTML page is over
**1,990,000 bytes** (`PAGE_SIZE_LIMIT` in `scripts/lib/page-size.mjs`), just under
the 2 MiB Ahrefs measures. It runs after the payload rewrite, so it measures what a
crawler downloads, and it reports each offending page with its size.

- **It covers every page**, not only chapters.
- **It measures HTML only.** The flight files aren't gated. Ahrefs flags HTML pages,
  and Google's docs say each resource referenced in the HTML is fetched separately,
  with its own 2 MB limit.

<a id="formulas"></a>
### Formulas are served as LaTeX source

KaTeX's markup for a formula is about 100 times the size of its LaTeX: the 1,326
formulas in `alice-bob-euler-es-fermat` are 13 KB of LaTeX and 1.5 MB of KaTeX HTML.
So the export doesn't typeset them. `mathSource` in
`lib/utils/math.ts` writes each formula as its authored LaTeX in a
`<span class="tex-src">` (with `data-display` for a display formula), and
`components/content/MathEnhancer.tsx`, mounted in the root layout, typesets them in
the browser.

- **What a crawler reads.** A crawler that runs no script reads the LaTeX as text,
  and that's the one form a text extractor recovers a formula in. KaTeX's glyph run
  strips `a^{p-1}` to `a p − 1`.
- **Invalid LaTeX still fails loudly.** `mathSource` still parses each formula, and
  one KaTeX rejects ships as KaTeX's own `katex-error` span, as it did when the server
  typeset everything.
- **The KaTeX bundle loads on every page**, about 75 KB gzipped, since the enhancer
  is in the root layout. A page with no formulas pays for it too.
- **`?math=source`** skips typesetting, to see a page as it's served.
- **Without JavaScript**, the formulas stay as LaTeX and a strip at the bottom of the
  screen asks the reader to turn JavaScript on. It's `position: sticky`, not `fixed`,
  so at the end of the page it sits below the footer instead of over it.

**The order formulas are typeset in.** The work is cut into 8 ms slices, so a dense
chapter never blocks scrolling.

1. **Where the reader arrives**, all at once: from the arrival target down to two
   screens below it. The target is the URL fragment, or the reference a
   knowledge-base highlight arrival scrolls to (`ARRIVAL_EVENT` in
   `lib/kb/highlight.ts`). Before that arrival marks its references, the enhancer
   typesets the paragraphs around them, since a swap anywhere in a paragraph rewraps
   its lines and resizes the marked box.
2. **Formulas within a screen of the viewport**, nearest to the screen first. A fast
   scroll queues every formula it passes, and the ones where the reader stopped go
   before those.
3. **The rest**, while the browser is idle.

**Keeping the reader in place.** A typeset formula is a different size from its
source, so each swap moves everything below it. Two rules stop that from moving the
reader:

- **Nothing is swapped while the page scrolls**, or for 200 ms after a scroll, new
  content, or an arrival. A smooth scroll to an anchor fixes its destination when it
  starts, so content growing above the anchor mid-scroll would land the reader short
  of it.
- **Each slice keeps one element where it was on screen**, and scrolls by however far
  the slice moved it. That's the arrival target until the reader scrolls, clicks, or
  types, and the element a third of the way down the viewport after that. Safari has
  no scroll anchoring of its own, and the element Chrome anchors to can be the formula
  being replaced.

Raw LaTeX still shows in two places: during a scroll, since nothing is swapped then,
and for a moment after it stops, about the 200 ms settle time.

`scripts/check-math-source.mjs` checks the served side
([quality gates](quality-gates-and-artifacts.md)), and `e2e/math.test.ts` checks the
browser side.

## Content model fields

Chapter YAML files in the content repo carry two fields the pipeline depends on
(the website loader normalizes kebab → camel: `published`, `legacyPath`):

- **`published`** (bool, default `false` when absent) — whether the chapter is
  served as real content on `youproof.org`. On a deployed environment it also
  decides whether the knowledge-base entities that chapter embeds get pages of
  their own (see [knowledge-base pages](#knowledge-base-pages)).
- **`legacy-path`** (optional) — the chapter's old path on the `youproof.hu`
  domain.

<a id="canonical-url-rule"></a>
## Canonical URL rule

One rule maps content-model position to public path — used by both the static
export routes and the [worker manifest generator](migration-worker.md), so they
always agree. Every page is **locale-prefixed**, and every segment after the locale
is a **`slug`**, never a `name`; the container segments (`konyvek`, `fejezetek`, …)
are localized data in `lib/i18n/locales.json`. `lib/i18n/url.ts` is the single
constructor — nothing string-concatenates a path.

| content-model position | public path |
|---|---|
| home | `/{locale}` |
| book | `/{locale}/{book}/{book-slug}` |
| chapter | `/{locale}/{book}/{book-slug}/{chapter}/{chapter-slug}` |
| article / newsletter / landing | `/{locale}/{container}/{slug}` |
| page | `/{locale}/{slug}` — at the locale root, so a page slug may not collide with a container segment |
| listing pages | `/{locale}/{container}` |
| knowledge-base root | `/{locale}/tudasbazis` |
| definition / theorem index | `/{locale}/tudasbazis/{definiciok\|tetelek}` |
| glossary | `/{locale}/tudasbazis/fogalmak` |
| definition, theorem | `/{locale}/tudasbazis/{definiciok\|tetelek}/{slug}` — flat, no namespace |
| proof | `/{locale}/tudasbazis/tetelek/{theorem-slug}/bizonyitasok/{slug}` |
| remark | `…/{owner-path}/megjegyzesek/{slug}` — under its definition, theorem or proof |

Parts and sections are **not** part of a public URL: a part is flattened out of
chapter paths and a section is a fragment on its item's page (see
[Anchor rule](#anchor-rule)). `legacy-path` is a chapter-level field, so it maps a
legacy `.hu` URL straight to the chapter's canonical `.org` path.

Knowledge-base entities (`definition`, `theorem`, `proof`, `remark`) nest owned
types under their owner and keep namespaces out of the path entirely — a node's URL
must survive a namespace reorganization, which is why definitions and theorems are
flat. See [i18n design §4a](i18n-design.md#4a-addendum--knowledge-base-entities) for
the reasoning and [§2](i18n-design.md#2-url-shape-generalized) for the full shape
list.

<a id="knowledge-base-pages"></a>
### Knowledge-base pages, and which entities get one

Every knowledge-base entity is *also* rendered inline inside a chapter, via
`embed` blocks, so it has two addresses: the in-chapter anchor and its own
page. Which one a cross-reference resolves to depends on the **rendering context**,
not on the target, and both are resolved at build time: every link of a resolved
reference carries an `href` and a `kbHref` (`RefLinkSegment` in
`lib/content/types.ts`, see [References](#references)).

An entity gets a page of its own under two conditions, and `kbPageExists` in
`lib/content/graph.ts` is the one place they live — `generateStaticParams`, the two
type indexes, the glossary, the backlink index, the ownership-chain links and the
sitemap all ask it, because a disagreement would mean an internally generated link
that works locally and 404s on staging:

1. the entity is **embedded in a chapter** — one rendered nowhere in the narrative
   has no context to show and nothing linking to it;
2. on `staging`/`production`, that **chapter is published**. Locally the gate is
   off, so drafts are previewable — the same environment switch the chapter stubs
   already use.

The consequence is a deliberate divergence in page sets, which is why the gate is
centralized rather than repeated:

| build | HTML pages | of which knowledge-base | entity pages |
|---|---|---|---|
| local dev (`SITE_ENV` unset) | 587 | 541 | 537 |
| `staging` / `production` | 439 | 393 | 389 |

The 46 pages that are not knowledge-base pages are the same in both. The 4
knowledge-base pages that are not entity pages are the root, the definition and
theorem indexes, and the glossary.

Three layers keep the divergence from producing dead links. Where a link is
*optional* — a backlink row, an ownership-chain link — the gate simply drops it, so
a page never advertises a page this build does not have. Where it is a
**cross-reference**, dropping it would silently lose an authored citation, so
`validateKbLinks` throws: every resolved knowledge-base href must land on a
generated page or the build fails. The postbuild `check-anchors.mjs` then resolves
the internal fragment links against the exported HTML, and the live crawl on staging
is the last layer — it is the only one that sees whole-path links, which
`check-anchors` does not validate (see
[quality gates](quality-gates-and-artifacts.md)).

### What an entity page serves in its markup, and what it does not

Anything a crawler should follow is in the served HTML, with one exception: an
inbound-reference list. The three panel contents that are such a list — `incoming`
(the whole entity), `term` (one selected term) and `claim` (one selected claim) —
are still built on the server and still travel in the RSC payload, but they are held
out of the HTML pass until the reader opens the panel
(`components/kb/panels/DeferredPanelContent.tsx`, wired in
`components/kb/Panel.tsx`; `DEFERRED_PANEL_KINDS` in
`components/kb/KbEntityPage.tsx` is the one place that says which contents those
are). They are the transpose of edges the citing pages already state in their own
markup, so serving them here repeats what a crawler can already read, at length: on
the busiest entity page they were most of the document. Everything else is served as
it always was — the body, the ownership chain, the `context` panel, the `reference`
panels, the indexes, the glossary, and every section's own shell, heading and data
attributes. Two consequences follow. A reader with no JavaScript loses the three
lists and is given one sentence saying so in the `incoming` section, rather than the
same sentence under every empty section (`KbPanelSection.noJsNote` and `noJsCss` in
`components/kb/Panel.tsx`). And the rows have changed channel rather than left the
export, so both channels are gated: `scripts/check-deferred-panels.mjs` holds the
markup to this rule, and `scripts/check-anchors.mjs` reads hrefs out of the payload
as well as the markup, which is what keeps the deferred rows' fragment targets
checked.

### The structured data a knowledge-base page carries

What the markup states in Hungarian prose and CSS classes, every knowledge-base page
also states in a form that needs no inference: one `application/ld+json` block,
holding a single `@graph` of nodes whose `@id`s are the canonical URLs of the things
they describe (`lib/content/structured-data.ts` builds it,
`components/kb/StructuredData.tsx` renders it, and a browser neither executes nor
draws it). An entity page describes itself as a `WebPage` whose main entity is a
`CreativeWork` — carrying the Wikidata concept URI for "theorem", "proof" or
"mathematical definition" as its `additionalType`, because schema.org has no type for
any of them — plus its `BreadcrumbList`, `Chapter` and `Book` stubs for the place in
the narrative it was lifted from, and a `DefinedTerm` for each term it introduces. The
four index pages are `CollectionPage`s: the definition and theorem indexes over an
`ItemList` that is named and counted but whose members are not enumerated, the
glossary over the `DefinedTermSet` those terms belong to, and the knowledge-base root
over nothing but its trail. The locale root carries the two site-scope nodes,
`Organization` and `WebSite`, that every other page's `isPartOf` points at. That is 542
blocks in a full export: 537 entity pages, the 4 index pages, and the locale root.

Two rules govern what may go in. It is **derived, never authored** — every string
comes from the graph through the same helpers the visible page uses, so no content
file will ever grow a `jsonld:` field and the block cannot disagree with the page it
sits on. And it states **outgoing edges only**: no page declares what cites it, for
the same reason the inbound lists are held out of the markup above. The whole graph is
still recoverable in both directions by reading the pages, and the busiest page's
block stays a couple of kilobytes instead of a couple of hundred.
`scripts/check-structured-data.mjs` holds the export to both — it parses every block,
requires exactly one per page that serves the entity panel, requires each `@id` to be
declared once, resolves every address on our own origin against the files the export
actually contains, and rejects an edge the page's own markup does not already make,
which is what an inbound reference would be.

`llms.txt` is the other machine-facing artefact of this kind and works the same way: a
short curated map of the site written from the graph at prebuild by
`scripts/gen-llms-txt.mjs`, shipped as an ordinary file in `public/`, and checked
after the build by `scripts/check-llms-txt.mjs` — every link resolves in the export
and every count in it is re-derived from the graph, because a generated file whose
generator stopped running looks exactly like one that is current.

`app/robots.ts` allows the whole site on production and singles out nothing. The
per-page `*.txt` RSC payloads — a second complete copy of every page's prose, 59 MiB
in the export — were disallowed for a while on duplicate-content grounds, and are not
any more. Nothing publishes their URLs: no `<a>`, no `<link rel="prefetch">`, no
sitemap entry, not even a literal in the framework JS, which appends `.txt` to a
pathname at navigation time. So the rule guarded a crawl that needs the client router
driven or the path guessed, while `/*.txt` also matched `/robots.txt` and left the file
disallowing itself. Should payload indexing ever show up in a real report,
`X-Robots-Tag: noindex` on `*.txt` from the response-header ruleset in
[`../infra/cloudflare/terraform/zone/response-headers.tf`](../infra/cloudflare/terraform/zone/response-headers.tf)
is the tool for it — it stops indexing without blocking access.

<a id="anchor-rule"></a>
## Anchor rule

The companion of the canonical URL rule, for everything that has an address but no
page of its own: a **part**, a **section**, a **claim**, a **terms entry**, and a
knowledge-base entity rendered inside a chapter rather than on its own page.

An anchor is a dotted path of `{localized-container}.{slug}` steps, taken
**relative to the page it is rendered on** — except that a knowledge-base entity is
always rooted at its own type container, exactly as its URL is, because its address
must not depend on where it happens to be embedded.

| page | anchors it emits |
|---|---|
| book index | `reszek.{part}` |
| chapter / standalone item | `szakaszok.{section}`; per embedded entity `definiciok.{d}`, `tetelek.{t}`, `tetelek.{t}.bizonyitasok.{p}`, `…​.megjegyzesek.{r}`, each optionally followed by `.fogalmak.{term}` or `.allitasok.{claim}` |
| knowledge-base entity page | `fogalmak.{term}`, `allitasok.{claim}` |

Both halves are localized: the container segments come from the same
`locales.json` `containers` dictionary the URL segments come from, and the key is
the node's `slug`. A fragment is URL text a reader sees and copies, so it reads in
the page's language.

`.` is the separator, which is why no `name` or `slug` may contain one — see
[i18n design §9](i18n-design.md#9-identifier-rules--names-and-slugs). A `.` in an
HTML `id` is valid and needs no URL encoding, but it *is* a class separator in a CSS
selector: `getElementById`, `:target` and `[id="…"]` are fine,
`querySelector('#' + id)` is not.

The anchor builders live in `lib/content/urls.ts` and the localized segments in
`lib/i18n/locales.json` — the same dictionary the URL segments come from, so an
anchor segment and a URL segment for the same concept cannot drift apart. The
cross-reference targets in the content YAML use the identical path shape with
canonical English segments and `name` keys instead. `parseFqn` in
`packages/content-model` parses them, and the content repo's `docs/content-model.md`
specifies that grammar for authors.

<a id="references"></a>
## References

A cross-reference in the prose is an item of its file's `references` list, and the
text cites the item by its zero-based index: `[0]`, `[1]` and so on. Chapters, their
sections, knowledge-base entities, standalone items and their sections can each carry
a list. `readReferences` in `packages/display-templates` reads the parsed list and
checks it against the file's text, and the loader (`lib/content/loader.ts`) fails the
build on the problems it reports.

```yaml
references:
  - { display: the-index-label, target: definitions.peano-axiomarendszer }
  - { text: "a [kis Fermat-tétel]", target: theorems.kis-fermat-tetel }
  - display: the-chapters
    targets:
      - books.alice-es-bob.chapters.alice-es-bob-rendet-tesz
      - books.alice-es-bob.chapters.alice-es-bob-eladosodik
```

A target may also be a section of a standalone item, such as
`articles.puthagorasz-sotet-oldala.sections.euklidesz-bizonyitasa`. It links to the
section's `szakaszok.{slug}` anchor on the item's own page, and a template reads its
`target.index` as its number within the item (`1.`, `2.`, …), the number its page
shows. A section of an unpublished item logs a warning and links into the stub, as a
reference to the unpublished item itself does.

An item has `target` or `targets`, never both. `target` is the short form of a list of
one, and the loaded `RefEntry.targets` is always a list. It also has exactly one of:

- `display`, the name of a template in the display template collection of the file's
  locale (below);
- `text`, literal link text. `[...]` marks the link inside it, and text without
  brackets is a link as a whole. A `text` item has one target, at most one link and no
  `{...}` expression: an expression belongs in the collection. An external URL target
  always takes `text`, since no template accepts one.

A `display` item whose target is a term may also name `variant`, the term's word it
renders (see [Terms](#terms)). Without it the item renders the term's default variant.

Each item is used exactly once, and the list is in the order the text first uses its
items, so `[i]` is the i-th reference a reader meets. The reader reads the tokens from
the text fields `InlineText` renders, in the order the site renders them
(`REFERENCE_TEXT_FIELDS` and `referenceTexts`), at the top level and inside bold. The
token grammar is `inline-tokens.ts` in the same package, shared by `InlineText`,
`kb-excerpt.ts` and the reader. The two website readers decode the HTML entities of
a text with `decodeInlineEntities` from the same module before they read its tokens. It matches math first, so `$[0]_3$` is a formula and not a reference, and the
content of a formula block and the rows of a typewriter block are never read for
tokens.

The build fails, naming the file and every problem in it at once, on:

- a `references` dictionary keyed by name, the format the list replaced, and a `[name]`
  token in the text, which cited an entry of that dictionary;
- an unknown key in an item, or an item with both or neither of `display` and `text`,
  or of `target` and `targets`;
- a `display` that is not a template of the file's locale, a target type the template
  doesn't accept, or a number of targets the template doesn't take;
- the same target twice in one item;
- a `variant` on a `text` item or on an item with a target that isn't a term, and a
  `variant` that is empty or not text;
- a `[i]` with no item, an item the text never uses or uses more than once, and a list
  out of order.

A `variant` the target term doesn't have is caught when the reference resolves, since
that is when the term is known (see below).

### Terms

A definition, theorem, proof or remark lists the terms it introduces in its `terms`
map. A term declares its words as **variants**, each in the shape of a label variant: a
`canonical` word and its `cases`.

```yaml
terms:
  congruence-of-integers:
    slug: egesz-szamok-kozotti-kongruencia
    display: kongruens
    default: egesz-szamok-kozotti-kongruencia
    variants:
      egesz-szamok-kozotti-kongruencia:
        canonical: egész számok közötti kongruencia
      kongruencia:
        canonical: kongruencia
        synonym: true
        cases:
          acc: { base: kongruenciá, suffix: t }
          ins: { base: kongruenciá, suffix: val }
```

- `slug` is the term's localized anchor segment, and `display` is the text shown where
  the prose writes `[[congruence-of-integers]]`.
- `default` names the variant that is the term's canonical form, and a reference
  without `variant` renders it.
- A variant without `synonym: true` is a word the text uses for the term that the
  glossary doesn't list, such as a short name or a derived word.
- `cases` is sparse: a variant defines only the case keys its references use, and may
  define none. `base` goes inside the link and `suffix` after it.

`readTermMap` in `packages/content-model/src/terms.ts` reads the map, and
`toTermMap` in `lib/content/loader.ts` fails the build on every problem it reports. It
derives the term's `canonical`, the default variant's word, and its `synonyms`, the
words of the variants marked `synonym: true` in file order. The glossary, the
knowledge-base term panel and the `DefinedTerm` in the structured data read those two
fields. The reader rejects a term with `canonical` or `synonyms` of its own, the shape
before variants, and its message names the content repo's
`scripts/migrate-term-forms.mjs`. It also rejects a term without `default` or
`variants`, a `default` that isn't one of the variants, a variant key that isn't
kebab-case, a variant without a `canonical` word, two variants with the same
`canonical` word, a case key the file's locale doesn't declare in the label registry,
and a case without `base`.

### Display templates

The templates live in the content repo, one collection per locale at
`content/display-templates/display-templates.<locale>.yaml`. A new template is a
content change and needs no services release. `loadDisplayTemplateCollections` in
`lib/content/loader.ts` reads the collection of every configured locale into the raw
graph with `readDisplayTemplateCollection` from the engine package, which checks every
template as it reads it, so an invalid template fails the build even when nothing uses
it. A locale without a file has no templates.

```yaml
the-index-label:
  targets: [definition, theorem]
  template: "{the(target.index)} [{target.index} {capital(target.label.canonical)}]"

the-chapters:
  targets: [chapter]
  list:
    count: { min: 2 }
    item:
      first: "{the(target.index)} [{target.index}]"
      middle: "[{target.index}]"
      last: "{the(target.index)} [{target.index} fejezet]"
      separator: ", "
      last-separator: " és "
```

A template name is kebab-case. `targets` lists the target types the template accepts,
which can be any internal kind except `part`. A template has exactly one of `template`,
for a reference with one target, and `list`, for one or more. A `list` template may not
accept `term`, so a reference to a term always has one target, and a chain of terms in
the prose is one reference per term.

A template is text with `{...}` expressions and at most one `[...]`, the link. An
expression reads a field of the target's context, such as `target.index`,
`target.label` or a claim's or term's `target.parent`, or calls a builtin: `the`, `capital`,
`base`, `suffix` or `inflect`. `buildContext` in the engine builds the context of each
target type, and `TEMPLATE_CONTEXT_SHAPES` beside it
says which fields each type has, so the load-time check rejects a field the accepted
types don't have, an unknown builtin, a wrong number of arguments, a case key no locale
declares in the label registry `lib/i18n/labels.json`, and more than one link. A text
with no `{...}` is a valid template, for a phrase that repeats.

A label has the same shape wherever it appears: `base`, `suffix` and `inflect` take
it, and `.canonical` reads its word. The registry holds the words of each label type:
the knowledge-base entity types and `claim` (`LABEL_TYPES` in
`packages/content-model/src/labels.ts`). An entity's `target.label` is its type's word,
in the variant its `label` field names or the type's default. A claim's `target.label`
is its owner's claim noun: the `claim` variant the owning definition, theorem or remark
names in `claim-label`, or the type's default, `statement` (`állítás`) in Hungarian.
The loader rejects a `claim-label` on a proof and one that isn't a `claim` variant of
the entity's locale (`readClaimLabel` in `lib/content/loader.ts`). The knowledge-base
claim panel is titled with the same noun after the claim's number (`kbClaimTitle` in
`lib/content/graph.ts`). A term's `target.label` is the variant the reference names in
`variant`, or the term's default, and its `target.parent` is the owning entity's index
and label. So the same templates inflect a term's word as an entity's:

```yaml
term-label-acc:
  targets: [term]
  template: "[{base('acc', target.label)}]{suffix('acc', target.label)}"
```

The `cases` of each locale in the registry is the vocabulary of case keys: the keys a
template may name and a variant may define. No variant has to define them all. A label
variant in the registry or a term variant defines the cases its references use, and the
reader of each rejects a key its locale doesn't declare and a case without `base`.
What a variant lacks is found per reference: a reference whose template reads a case
its target's label doesn't define fails when it resolves (below). So the registry no
longer proves at load that every template works on every target. A template and a
target nobody has combined yet are tested when a reference combines them.
`templateLabelCases` in `packages/display-templates/src/check.ts` lists the case keys
a template reads from `target.label` and `target.parent.label`, for a check that
needs them without resolving a reference.

`the` gives the definite article for the text it is passed, from the
`definite-articles` ruleset of the template's locale. A ruleset is a named, ordered
list of rules for one locale, in the content repo at
`content/rulesets/{ruleset-name}.{locale}.yaml`, so the Hungarian articles are in
`content/rulesets/definite-articles.hu.yaml`:

```yaml
- { if: regex, params: ['^(1|1\d{3}|5\d*)(?!\d)'], then: az }
- { if: regex, params: ['^\d'], then: a }
- { if: starts-with, params: [a, á, e, é, i, í, o, ó, ö, ő, u, ú, ü, ű], then: az }
- { if: regex, params: ['^\p{L}'], then: a }
```

The first rule whose condition matches the string gives the result. A rule has `if`
and `then`, and `params` when the condition takes any. `starts-with` takes one or more
prefixes, `regex` takes one pattern, and both ignore case; a pattern is read as
Unicode. `always` takes no `params`, matches every string and must be the last rule.
A string no rule matches fails the build with the string, the ruleset and the template
named, so a ruleset without an `always` rule, like the Hungarian one, rules on every
string it is given. `the` never reads a label: a template passes it the text it
renders, such as `target.index` or a word from `target.label`, so the article follows
the actual word. The number rules are data too, and apply to Hungarian only.

`loadRulesetCollections` in `lib/content/loader.ts` reads every file in
`content/rulesets` into the raw graph, by locale and name, with `readRuleset` from
`packages/display-templates/src/rulesets.ts`. A missing folder holds no rulesets. The
build fails on a file whose name isn't `{ruleset-name}.{locale}.yaml` with a kebab-case
name and a configured locale, a file that isn't a non-empty list of rules, an unknown
key in a rule, a rule without `if` or `then`, an unknown condition, `params` that don't
fit the condition, a pattern that doesn't compile and a rule after an `always` rule.
Before any reference resolves, `checkCollectionRulesets` fails the build on a template
that calls `the` in a locale with no `definite-articles` ruleset. The engine takes the
rulesets from its caller, as it takes the collection and the registry:
`resolveReference` and `resolveTemplate` receive the locale's rulesets in their
options.

A `list` renders several targets with one template:

- `count` is an exact number or a range with `min` and `max`. `min` defaults to 1, a
  range without `max` is open, and `min` must be smaller than `max`.
- `item` holds the positional forms. `first` is required, `middle` defaults to `first`,
  and `last` to `middle`. `only` is the form of a lone item and has no default; it is
  required when `count` allows one target or the template groups. `separator` goes
  between items and `last-separator`, which defaults to `separator`, before the last
  one. Each form is resolved against its own target, so `the` picks the article per
  item and each `[...]` links to that item's target.
- `before` and `after` are text around the whole list. They and the separators can hold
  neither an expression nor a link.
- The targets are sorted by their position in the content (`buildContentPositions` in
  `packages/content-model`, the site's reading order) unless the template sets
  `order: authored`.
- `group-by` splits the sorted targets into groups that share a `label` (the entity
  type and label variant, for definitions, theorems, proofs and remarks), a `parent`
  (the owning entity, for claims) or a `type`. The groups come in the order of their
  first member, the item forms and separators apply within each group, and `group`
  gives the `separator` and `last-separator` between groups. `group` is required with
  `group-by` and not allowed without it.

For chapters 13 and 14, `the-chapters` above renders `a [13.] és a [14. fejezet]`.

`resolveDisplayTemplates` in `lib/content/graph.ts` resolves every item to
`RefEntry.segments` with `resolveReference` from the engine: plain text and link
segments in reading order, each link with its target. `resolveRefHrefs` then gives
each link its `href` and `kbHref`. A `text` item resolves through its brackets, a
`display` item through its template. `resolveReference` returns the reason an item
can't render, and the website fails the build with it, naming the item's index and
its file's node. That covers a target that doesn't render exactly one link, a
`variant` the target term doesn't have, a string the `definite-articles` ruleset has no
rule for, and a missing case. The message for a missing case says which of two things
went wrong: the target's locale doesn't declare the key, or the label the template read
doesn't define it. Then it names the term and its variant, or the entity or claim label
variant and the locale, and the target that renders it. The build stops before any page
renders, so a missing form can't reach the site as a wrong word. `InlineText`
upper-cases the first visible character of a reference at the start of a sentence,
in whichever segment holds it. A reference starts a sentence when the text before it,
within the same run of plain or bold text and with trailing whitespace dropped, ends
in `.`, `!` or `?`, or when that text is empty and the run itself starts a sentence:
the whole text does, and a bold run does when the same rule says so for the run's own
position. So `Ha $n$ ***[0]...***` keeps the reference lower case, and `Vége. **[0]**`
capitalizes it. The rule is `atSentenceStart` in `inline-tokens.ts`, and
`placedInlineTokens` there reads a text's tokens with it, which `InlineText` renders
from, passing a bold run's own sentence start to its inner text. `renderedReferences`
walks the same way into bold and lists each reference and `[*]` with its sentence
start, for a reader that needs the placements without rendering, such as the editor.
`InlineText` reads the text after `decodeInlineEntities` from the same module has
replaced its HTML entities, and a caller of `renderedReferences` decodes it the same
way. The same rule capitalizes a figure's `[*]`.

Every target of an item is an incoming reference of its own. The backlink index counts
one citation per target per item, so a count is the number of times the source cites
the target. The outgoing reference panels, the knowledge-base links (`kbRefs` swaps
each link's `href` for its `kbHref`) and the structured data citations all walk the
link segments, one per target.

The engine itself is the workspace package `@youproof.org/display-templates`
(`packages/display-templates`): the expression language and its builtins, the template
checks, list resolution, the segment helpers, the collection reader with the defaults
it fills in, the `references` list reader, the ruleset reader and its application,
the inline token grammar with its entity decoding and sentence-start rule, the context of
each target type, the group keys and the resolution of a reference to segments. Its
one dependency is the sibling package `@youproof.org/content-model`
(`packages/content-model`), which holds the fully qualified name grammar, the parsed
reference target, the label registry check and lookups, the `terms` map reader, the
locale list reader,
and the numbering and reading order: chapter and section numbers, where each entity is
embedded and its chapter-scoped number (`buildEmbedding`), and the content positions.
Neither has a third-party runtime dependency or reads a file: both take parsed data.
The numbering and the contexts read a `ContentOutline`, plain data with the books,
the knowledge-base entities and the standalone items (`outline.ts` in
`packages/content-model` documents its shape). The website builds it from the graph
with `contentOutline` in `lib/content/outline.ts`, and the editor can build it from
the content it loads. The website consumes the packages from source, and they exist
as packages so the editor can read and render references with the same code. Reading
files, parsing the YAML, building the graph and reporting errors stay in the website. A figure's `self-reference.display` uses the same expression language
with its own context and stays inline in the figure block.

Content pull requests never build the site, so the content repo's
`scripts/check-refs.mjs` runs the build's own reference and template checks from a third
package, `@youproof.org/content-checker` (`packages/content-checker`). Its
`build.mjs` bundles `src/index.ts`, the two packages above, the locale list from
`lib/i18n/locales.json` and the locked js-yaml into one self-contained ES module,
`packages/content-checker/content-checker.mjs`, which is committed. Regenerate it with
`pnpm --filter @youproof.org/content-checker generate` after changing any of its
sources; the same inputs give the same bytes. The website unit test job in
`deploy-to-cloudflare.yml` regenerates it on pull requests and fails when the committed
file differs. The file offers what the script needs: parsing YAML as the site does,
reading and checking a template collection, reading and checking a file's `references`
list with the item, token or key each problem is about, and the source offset of each
`[i]` token the site reads. It also exports the readers of a `terms` map
(`readTermMap`) and of a ruleset file (`readRuleset`, with `rulesetFileName` and
`applyRuleset`), and `templateLabelCases`, the case keys a template reads from a label. `check-refs.mjs` loads it from a services checkout, and the
content repo's `ref-check.yml` downloads it from `stable/staging`, so a change to these
checks reaches content pull requests when it reaches `stable/staging`.

## Not-found & stub behavior

Migrated chapters can link to chapters that aren't migrated yet. To avoid hard
404s on internal links, `generateStaticParams` enumerates **all** chapters
(published or not), so every referenced chapter path resolves to a real static
page. Behavior by case:

| Case | Page generated | Robots directive on production |
| --- | --- | --- |
| `published: true` | Normal chapter content. | none (indexable) |
| `published: false` + `legacyPath` | `NotMigratedStub` — "not migrated yet", with a link to `https://youproof.hu{legacyPath}` (legacy host). | `noindex, follow` |
| `published: false`, no `legacyPath` | `UnavailableStub` — generic "Sorry" not-found page (no legacy link). | `noindex, nofollow` |
| Path with no YAML at all | Next.js `not-found.tsx` (generic Sorry) at build; a genuinely non-existent path with no object falls through to the [CDN/bare-404 case](cdn-and-r2.md#custom-404-limitation). | `noindex, nofollow` |

The two container-root dead ends — `/{locale}/konyvek` and `/{locale}/landing`, which
have no directory page to serve — render `UnavailableStub` too, and carry its directive.

This means **every referenced chapter/article needs a YAML file** (at minimum
`published: false` + `legacy-path` if applicable) so the export has something to
generate a stub from. Only genuinely non-existent paths (no YAML at all) fall
through to the CDN-level/bare-404 case.

The generic "Sorry" not-found page is also emitted as `404.html` and uploaded to
the content bucket so the CDN can reference it as a fallback object where the
plan tier allows (see [CDN & R2](cdn-and-r2.md#custom-404-limitation)).

## What is indexable

Production is the only indexable environment, and on production the stub pages are
the only pages held out of the index. Both halves are gated by the `SITE_ENV` build
var, read at build time and baked into the static export.

### Off production — nothing is indexable

`SITE_ENV` is checked for the exact value `production`, so staging, a preview, and an
unset or misspelled value all take this branch. That is the fail-safe direction: a
mistake in the variable noindexes a site that should have been indexable, which is
recoverable, rather than exposing one that should not have been.

- The root layout emits `<meta name="robots" content="noindex, nofollow">` on **every**
  page.
- `app/robots.ts` emits a disallow-all `robots.txt`.
- A zone response-header rule adds `X-Robots-Tag: noindex, nofollow` on every non-apex
  `.org` host, covering the asset types that cannot carry a meta tag — see
  [`../infra/cloudflare/terraform/zone/response-headers.tf`](../infra/cloudflare/terraform/zone/response-headers.tf).

Three layers, because they fail differently: `robots.txt` stops a crawler that reads
it, the meta tag stops the one that crawled anyway, and the header covers what has no
`<head>`.

### On production — the stubs, and only the stubs

`robots.txt` is `Allow: /` with a `Sitemap:` line, no page-level directive is emitted,
and the [stub pages](#not-found--stub-behavior) carry one apiece:

| Page | Directive | Why |
| --- | --- | --- |
| `not-migrated` stub | `noindex, follow` | The page has no content of its own to index, but its one link goes to the legacy `.hu` page that does — and production keeps that page indexable (`SEO_NOINDEX="false"` on the migration worker), so `follow` is what keeps the content discoverable. |
| `unavailable` stub | `noindex, nofollow` | A dead end with nothing behind it. |
| everything else | none | Indexable. |

**`robots.txt` and the meta tag are different layers, not alternatives.**
`robots.txt` governs crawling, the meta tag governs indexing, and the second only
takes effect if the first permitted the fetch. A URL disallowed in `robots.txt` can
still be indexed from inbound links alone — Search Console reports it as "indexed,
though blocked by `robots.txt`" — and the `noindex` on it is never read. So
`Allow: /` on production is not in tension with noindexing the stubs; it is the
precondition for it. Disallowing those paths instead would leave them indexed
indefinitely.

`noindex` also only takes effect on a recrawl, so a page already in the index leaves
it over days to weeks. Search Console's **Removals** tool gives a temporary hide if
that is too slow.

The rule lives in `stubRobots` in `lib/i18n/metadata.ts`, and which stub a page renders
in `stubKindFor` in `lib/content/stub.ts` — one definition, read by both the routes that
render the stub and the `generateMetadata` that describes it. `scripts/check-robots-meta.mjs`
gates the result in the built export on every build.

`/sitemap.xml` is a `<sitemapindex>` over per-type child sitemaps, split out of the
single exported `<urlset>` by a postbuild step — see
[i18n design §7](i18n-design.md#sitemap).
