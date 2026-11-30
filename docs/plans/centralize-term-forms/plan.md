# Centralize term forms

Give a term its words and their inflected forms once, in the term's own definition,
and let a reference name a template instead of carrying the link text. A reference
to a term then reads like a reference to a theorem: a `display` and a `target`.

This is the "Terms" item under "Later phases" in
`docs/plans/centralize-display-templates/plan.md`. It builds on that plan, on
`docs/plans/centralize-entity-labels/plan.md` and on
`docs/plans/claim-noun-registry/plan.md`, all three implemented on the
`references-refactor` branches of the services, content and editor repos.

Status: proposal, for review. Each design section names the options and the one this
plan recommends. Every question at the end is decided. Two of them, 5 and 10, are
settled in the reviews of the data files in steps 4b and 4a.

## Current state

Measured on the content repo's `references-refactor` branch at `55c0c8a`. Rerun with
`node measure.cjs <content dir> <js-yaml module path>`, next to this plan.

### How a term is written today

A term is an entry of the `terms` map of a definition, theorem, proof or remark:

```yaml
terms:
  carmichael-number:
    slug: carmichael-szam
    display: '[univerzális álprím]nek vagy [Carmichael-szám]nak'
    canonical: Carmichael-szám
    synonyms:
      - univerzális álprím
```

`display` is the text the owner's body shows where it inserts the term with
`[[carmichael-number]]`, once per term. `canonical` and `synonyms` feed the glossary,
the term panel, the knowledge-base page and the JSON-LD (`glossary-rows.ts`,
`TermPanel.tsx`, `structured-data.ts`). The site loader takes the map as it is:
`toTermMap` in `apps/website/lib/content/loader.ts` casts it without checking a
field.

A reference to a term is a `text` item, and the case ending is usually typed after
the token in the body:

```yaml
references:
  - { text: egységelem, target: definitions.gyuru-test.terms.identity-element }
body:
  - type: narrative
    content: A gyűrű [0]e ...
```

The template engine already knows the type. `term` is a template target type with
the fields `name`, `type`, `parent.index` and `parent.label`
(`packages/display-templates/src/context.ts` and `check.ts`), but the collection has
no template that accepts a term.

### Numbers

302 terms in 116 files: 234 on definitions, 59 on theorems, 9 on remarks, none on a
proof. 90 terms have synonyms, 136 synonyms in all.

14,159 references target a term, every one a `text` item. They cite 276 of the 302
terms with 803 distinct link texts, 912 distinct pairs of term and link text.

| The link text, brackets aside, is | References | Distinct (term, text) |
|---|---|---|
| the term's canonical form | 6,792 | 190 |
| one of its synonyms | 1,226 | 40 |
| another word | 5,933 | 597 |
| another word, with math in it | 208 | 75 |

| Distinct link texts per cited term | 1 | 2 | 3 | 4 | 5 | 6 to 10 | 11 or more |
|---|---|---|---|---|---|---|---|
| Terms | 79 | 61 | 50 | 31 | 23 | 23 | 9 |

6,360 of the 14,159 citations have letters typed right after the token, 297 distinct
endings. Sorted by the shape of the ending, 4,428 look like one of the 13 Hungarian
case keys the label registry has today (`pl` 1,113, `acc` 1,068, `poss` 579, `ine`
373, `dat` 367, `sub` 286, `ins` 236, `all` 131, `ela` 117, `poss-dat` 79, `pl-ine`
35, `poss-ine` 29, `poss-ela` 15). The other 1,932 spread over 236 endings. The 40
most used of those cover 1,406 citations, led by `okat` 133, `ét` 127, `át` 85, `i`
76, `oknak` 58, `okra` 58, `okból` 55, `eket` 55, `ba` 53 and `ról` 42. The shape
match is by suffix only, so it is an estimate until the endings are reviewed (step
4b).

2,446 citations follow an article (`a` or `az`) written in the text.

Counting the link text and the ending together, the content writes 2,539 distinct
surface forms of its terms, a median of 6 per cited term and 78 for the most cited
one.

### What the numbers show

- **The link text is rarely free prose.** Half of the references write the canonical
  form or a synonym exactly. The rest mostly write a shorter name, an inflected form
  or a derived word of the same term.
- **A term has more names in the text than in its definition.** 5,933 references use
  a word that is neither `canonical` nor a synonym. Typical cases: a short name
  (`művelet` for `kétváltozós művelet`, `maradékosztály` for `modulo $m$
  maradékosztály`), a derived word (`kongruens` for `kongruencia`, `kommutativitás`
  for `kommutatív művelet`, `generálható` for `ideál generálása`), and a form with
  the ending inside the link text (`magját`, `egész számok gyűrűjében`).
- **Inflection is split between three places.** 6,360 endings sit in the body after
  the token, an unknown share of the 5,933 "other word" references carry the ending
  inside the link text, and 58 mark the stem with brackets (`[kongruenciá]val`).
  The `link-references` skill in the content repo has the rule: a plain ending goes
  after the token, and a form whose stem changes is written out in `text`.
- **The cases in use go well past the 13 keys.** Plural accusative, possessive
  accusative, plural dative, illative, delative and the plural possessive are all
  common, and the tail has forms such as `jaitól` and `eihez` used once.
- **The article follows a simple rule, and the text breaks it 15 times.** See
  [Article](#article).
- **Some of what follows a token is not an ending.** `[12]hatvány` and
  `[7]tényezős` build a compound, and `-e` is the question particle.
- **295 references have math in the link text, on 23 terms.** 87 write a declared
  name that itself holds a symbol (`Euler-féle $\varphi$-függvény`, `modulo $m$
  maradékosztály`), and 79 write such a name with another symbol in its place
  (`modulo $p^{c+1}$ maradékosztály`). The other 129 are inflected forms of those,
  a symbol added to a plain name (`egész számok $\Z$ gyűrűje`), or a phrase
  around one (`kongruens modulo $p$`). See [Math in a name](#math-in-a-name).
- **The text has typos that only a list of forms would catch.** `kongurencia`,
  `kongurenciák` and `kongurenciát` are link texts of `kongruencia` today.

## Design

### Summary of the recommendation

1. A term declares its words as **variants**, in the shape of a label variant: a
   canonical word and its cases. `canonical` and `synonyms` become two readings of
   that list.
2. A reference to a term names a template with `display` and, when it doesn't mean
   the term's default word, the variant with `variant`.
3. Term templates read `target.label`, like entity and claim templates, so `base`,
   `suffix` and `inflect` work unchanged.
4. A variant defines only the cases its references use. The build fails on a
   reference whose template needs a case the variant lacks.
5. The migration harvests the variants and their forms from the text as it is
   written today. Nobody types 2,539 forms.
6. The work lands in two content phases: words first, with no change to any page,
   then cases.

### Where the forms live

| Option | Effect | Verdict |
|---|---|---|
| In the term, as variants with cases | One place per term, next to its `slug` and `display`. The forms travel with the file when the entity is translated. | This plan |
| In the label registry, like claim nouns | The registry would grow from 13 variants to several hundred, in the services repo, for words that belong to one content file each. A new term would need a services release. | No |
| A separate forms file per locale in the content repo | Keeps entity files short, but splits a term over two files and needs a second key scheme. | No |

### Term variants

```yaml
terms:
  congruence-of-integers:
    slug: egesz-szamok-kozotti-kongruencia
    display: '[egész számok közötti kongruenciá]nak'
    default: egesz-szamok-kozotti-kongruencia
    variants:
      egesz-szamok-kozotti-kongruencia:
        canonical: egész számok közötti kongruencia
        cases:
          acc: { base: egész számok közötti kongruenciá, suffix: t }
      kongruencia:
        canonical: kongruencia
        synonym: true
        cases:
          acc: { base: kongruenciá, suffix: t }
          ins: { base: kongruenciá, suffix: val }
          pl: { base: kongruenciá, suffix: k }
      kongruens:
        canonical: kongruens
        cases:
          pl: { base: kongruens, suffix: ek }
```

Rules:

- A variant is one word or phrase for the term, with `canonical` and `cases` in the
  label registry's shape (`LabelVariant` in `packages/content-model/src/labels.ts`).
  The registry's split holds here too: `base` goes inside the link and `suffix`
  after it.
- `default` names the variant that is the term's canonical form. The term's
  `canonical` is that variant's `canonical`, and its `synonyms` are the canonical
  words of the variants marked `synonym: true`, in file order. The loader derives
  both, so the glossary, the term panel, the knowledge-base page and the JSON-LD
  read what they read today and don't change.
- A variant and a synonym answer different questions. A variant is any word a
  reference can render for the term, so it exists because a sentence needs it. A
  synonym is a variant that is also a name of the concept: it could stand alone as
  a glossary headword meaning exactly this term. Synonyms are a subset of variants.
- A variant without `synonym: true` is a word the text uses for the term that the
  glossary doesn't list. Two kinds: a short name that leans on its context
  (`művelet` for `kétváltozós művelet`), and a derived word that isn't a name of
  the thing defined (`kongruens`, `generálható`). Today these exist only as link
  texts.
- A variant key is kebab-case, unique within its term, and the slug of the
  variant's canonical word (`kongruencia`). The script and the editor generate it.
  A variant belongs to one locale: a translated file declares the variants its own
  references need, so the keys are not shared between locales the way term keys
  are.
- `cases` is sparse. A variant defines the cases its references need, and may
  define none. The reason is size. The terms have 438 names before any short name
  or derived word is added (302 canonical forms and 136 synonyms), so the 13 cases
  of today alone would be 5,694 forms, against 2,539 the text uses, and the cases
  terms need are more than 13.
- The case keys a term may use are the locale's `cases` in `labels.json`, one list
  for labels and terms. A key the list doesn't declare fails the build. See
  [One case list, sparse for everyone](#one-case-list-sparse-for-everyone).
- `slug` and `display` keep their meaning. `display` stays hand-written (see
  [The inserted term](#the-inserted-term)).

The loader reads the new shape only. `canonical` and `synonyms` at the term level
are a build error whose message names the migration script, as a `references`
dictionary is one today. Services and content are released together, so no build
ever meets a mix of the two shapes.

### How a reference picks the word

```yaml
references:
  - { display: term-label, target: definitions.gyuru-test.terms.identity-element }
  - { display: term-label-acc, variant: kongruencia, target: theorems.egesz-szamok-kozotti-kongruencia.terms.congruence-of-integers }
```

An entity picks its own label variant and a claim gets its parent's. A term is
called different things in different sentences, so the choice belongs to the
reference.

| Option | Effect | Verdict |
|---|---|---|
| A `variant` field on the item | One new key, allowed only when the target is a term. Omitted for the default variant, which today is 48% of the references. | This plan |
| The variant in the target path (`...terms.congruence-of-integers.variants.kongruencia`) | No new item key, and it would work per target in a list. But a variant has no anchor and no page, so the path would name something that isn't addressable, and every reader of a target (anchors, backlinks, highlights, the editor's target tree) would have to strip it again. | No |
| A template per word | The collection would hold the words. That is the state the claim noun plan removed. | No |

### No list templates for terms

A list template may not accept `term`: a template with `list` and `term` among its
`targets` fails the collection check. So a reference to a term always has one
`target`, and `variant` never meets `targets`.

The text chains term references in about 262 places, counted by a simple pattern
of tokens joined by a comma or a conjunction: 231 pairs and 31 longer ones, such as
`[reflexív], [antiszimmetrikus] és [tranzitív]` and `[nullelem]től és
[egység]ektől`. They stay separate references, each with its own template.

| Option | Effect | Verdict |
|---|---|---|
| No list templates for terms | Chains stay as they are. One rule, checked when the collection loads. | This plan |
| Allow them, every term with its default variant | An author picks a list template and then can't choose the words. 52% of term references use a word other than the default. | No |
| Allow them with a variant per target (`targets` items that carry a `variant`) | A second item shape, for no gain in the text. | No |

A list template earns its place by what the members share: one noun, one ending and
one article, as in `a [7.] és [8. fejezet]ekben`. Terms share none of that. Each
member is its own word with its own ending, and in 112 of the 262 chains the
endings differ. A list also sorts its targets by their position in the content,
which is right for numbered things and wrong for words, whose order belongs to the
sentence. If a need shows up later, the third option fits the item shape without
changing what exists.

### Template context and templates

A term target gets `label`:

| Target type | Fields |
|---|---|
| `term` | `name`, `type`, `label`, `parent.index`, `parent.label` |

`target.label` is the chosen variant in the existing `Labels` shape. `buildContext`
in `packages/display-templates/src/context.ts` fills it and needs two things it
doesn't have today: the item's `variant`, and the term's variants. The outline
entity carries only the term keys (`OutlineEntity.terms` in
`packages/content-model/src/outline.ts`, read by `positions.ts`), so it gains the
variants, filled by `outlineEntity` in `apps/website/lib/content/outline.ts` for the
site and by the editor's loader for the editor.

The templates, one per case as decision 4 of the display templates plan has it:

```yaml
term-label:
  targets: [term]
  template: '{target.label.canonical}'

term-label-acc:
  targets: [term]
  template: '[{base(''acc'', target.label)}]{suffix(''acc'', target.label)}'
```

That is one template for the bare word and one per case key in use, about 25 to 30
if the review in step 4b gives the common endings a key. They differ only in the
key. A `case` field on the item was the alternative, and decision 4 below keeps one
template per case.

A missing case already fails the build: `base` and `suffix` throw
`TemplateCaseError`, and `resolveReference` in `reference-display.ts` reports it.
The message changes for a term, to name the term, the variant and the case, since
"the locale doesn't declare it" is no longer the only reason.

### One case list, sparse for everyone

Terms need case keys the registry doesn't have, such as the plural accusative. The
registry's rule today is that every variant defines every key of its locale's
`cases`, so each new key would have to be defined by all 13 entity and claim
variants, whether or not a template ever uses it on them.

| Option | Effect | Verdict |
|---|---|---|
| A second list, `term-cases`, for keys only terms use | No unused forms, and the registry keeps its rule. Two lists to explain. | No |
| One list, every label variant complete | About 13 forms for each new key, most never rendered. The claim noun plan turned down five new keys on every variant for that reason (its decision 6). | No |
| One list, and no variant has to be complete | One concept. A missing form is found per reference and no longer once at load. | This plan |

So the completeness rule goes, for label variants as well as for term variants:

- `cases` in `labels.json` is the vocabulary: the keys a template may name and a
  variant may define. The review in step 4b adds the new keys to it.
- A label variant defines the cases it needs. The 13 variants of today already
  define the 13 keys of today, and nothing is removed from them.
- A reference whose template reads a case its target's variant lacks fails the
  build. This is already how the engine behaves: `base` and `suffix` throw
  `TemplateCaseError`, `resolveReference` reports it, and the graph build stops
  with the file and the reference named (`apps/website/lib/content/graph.ts`). It
  happens before any page renders, so a missing form can't reach the site as a
  wrong word.
- What is given up: the registry no longer proves at load that every template
  works on every target. A template and a target that nobody has combined yet are
  tested when someone combines them. A new label variant can arrive with only the
  forms it is used in.
- A content pull request doesn't build the site, so `check-refs.mjs` checks the
  same thing per reference, for labels and terms alike (step 5). The editor
  renders its previews through the same engine and shows the error on the
  reference.

The template check (`check.ts`) is unchanged: it accepts a case key that any locale
declares, read from `cases` as today.

### What stays `text`

A term reference can still be a `text` item. After the migration that should be
left for:

- one-off phrases the content owner doesn't want as a variant;
- anything the review of step 4 marks as prose.

Letters after a token also stay legal, for compounds (`[12]hatvány`) and for
endings without a case key. The rule for authors changes from "type the ending
after the token" to "pick the case template, and type after the token only what no
template renders".

### Math in a name

The 295 references with math in the link text are two different things.

**A fixed symbol is part of the name.** `Euler-féle $\varphi$-függvény`, `rendezett
$n$-es`, `egész számok $\Z$ gyűrűje` and `modulo $m$ maradékosztály` with the `m`
of the definition. Nothing is special about these: a variant's `canonical` and
`base` may hold math, as a term's `canonical` does today, and the reference names
the variant. Its article comes from a rule for the symbol in the `definite-articles` ruleset.

**A parameter stands where the name has a symbol.** `modulo $p$ maradékosztály`,
`modulo $65$ redukált maradékosztály`, `kongruens modulo $n$`, `$R$ feletti
polinom`. The symbol changes from sentence to sentence, so no variant can hold it.

| Option | Effect | Verdict |
|---|---|---|
| Move the parameter out of the link | The text writes `modulo $p$` and the reference renders the short variant: `modulo $p$ [maradékosztály]`, `[kongruens] modulo $n$`. The page text is identical and the link is shorter. Needs nothing new. | This plan |
| A template argument | The variant holds a placeholder (`modulo {m} maradékosztály`) and the item passes the value. Keeps the whole phrase in the link, but adds placeholders to variants and arguments to references for about ten terms. | No |
| Leave them as `text` | The only term references that keep literal text and typed inflection. | No |

Which of the two a link text is gets decided in the step 4a review, where these are
about 80 of the 912 rows. With the first option no term reference needs `text`
because of math. The shorter links are intended changes in the equivalence check,
listed by rule: the text is the same and the link covers the variant only.

### Article

`the()` reads a leading number today and answers `a` for anything else, so it can't
write the article of a word. The entity and claim templates never needed that: their
article depends on the index.

2,446 citations follow an article written in the text. For 2,412 of them the article
fits the first letter of the link text: `az` before a vowel, `a` otherwise. 15 don't
fit, and they read as mistakes on the page today (`az művelet`, `a oszthatóság`,
`a euklidészi függvény` four times). In 19 the link text starts with math or
punctuation (`az $f$ szerinti kongruencia`, `a $\varphi$-függvény`), where the
article follows how the symbol is spoken.

| Option | Effect | Verdict |
|---|---|---|
| The article stays in the text | No engine change and no extra templates. An author who changes a reference's variant checks the article by hand, and nothing catches a wrong one. | No |
| The article stays in the text, and the check reads it | `check-refs.mjs` and the build warn when the `a` or `az` right before a term token doesn't fit the variant's word. Catches the 15 without touching the templates. | No |
| The template writes the article | `the()` also answers for a word, and a `the-term-label` family writes it. Changing the variant then changes the article with it. One more template per case key that is used with an article. | This plan |

The design:

**`the()` takes plain text and answers from a ruleset.** It never reads a label or a
variant. It tests the string it is given against the `definite-articles` ruleset of
the template's locale, from the top, and the first rule that matches gives the
article. A template passes it the form it renders, so the article follows the
actual word:

```yaml
the-term-label:
  targets: [term]
  template: '{the(target.label.canonical)} [{target.label.canonical}]'

the-term-label-acc:
  targets: [term]
  template: '{the(base(''acc'', target.label))} [{base(''acc'', target.label)}]{suffix(''acc'', target.label)}'
```

The article is outside the link, as in `the-index-label`. Nothing about articles
lives on a term or a variant.

**Rulesets live in the content repo**, in a new `content/rulesets` folder, one file
per ruleset and locale, named `{ruleset-name}.{locale}.yaml`. `the()` addresses
`definite-articles`, so the Hungarian rules are in
`content/rulesets/definite-articles.hu.yaml`:

```yaml
# Special cases first.
- { if: starts-with, params: ['$f$', '$I$', '$R$', '$n$'], then: az }
- { if: starts-with, params: ['$\varphi$', '$g$', '$0$', '$\Z$'], then: a }

# A leading number, by how it is spoken: egy, öt, ötven, ötszáz, ezer.
- { if: regex, params: ['^(1|5\d{0,3}|1\d{3})(?!\d)'], then: az }
- { if: regex, params: ['^\d'], then: a }

# A word, by its first letter.
- { if: starts-with, params: [a, á, e, é, i, í, o, ó, ö, ő, u, ú, ü, ű], then: az }
- { if: regex, params: ['^\p{L}'], then: a }
```

(The rules shown are a starting point. Step 2 writes the number rules, and step 4b
adds the special cases the content needs.)

Rules, on top of "first match wins":

- A ruleset is a list. A rule has `if`, the condition, `then`, the result, and
  `params` when the condition takes any.
- `starts-with` takes one or more prefixes and matches when the string starts with
  any of them. `regex` takes one pattern. Both ignore case, so `Euler-féle` matches
  the `e` prefix, and a pattern is read as Unicode.
- `always` takes no `params` and matches every string. It can only be the last
  rule. An English ruleset is that one rule: `{ if: always, then: the }`.
- **The Hungarian ruleset has no catch-all.** A string no rule matches fails the
  build, naming the string, the ruleset and the template. So a name that starts
  with a symbol or punctuation nobody has ruled on can't get `a` by accident, and
  the fix is a rule near the top.
- The string is tested as the template passes it, so a name that starts with math
  is tested with its source, `$f$ szerinti kongruencia`.
- The locale is the template's: the locale of the collection the template is in,
  which is also the locale of the file that holds the reference.
- `the()` keeps its one text parameter. The template check already rejects a label
  there.

**The numeric path moves into the rules.** Today `the()` answers `az` for a leading
1, 5 or 50 in code, for every locale. The number rules above replace that code and
make it Hungarian only. They also cover 51 to 59, 500 to 599 and the thousands that
start with `ezer` or `öt`, which the code gets wrong and no index reaches today. No
existing template changes, and the equivalence check proves that every existing
article comes out the same.

**The engine gets the rulesets from its caller**, like the collection and the
registry. The site loads `content/rulesets` next to the collection, the content
check reads the same files, and the editor loads them from the content workspace
and reloads on change. A ruleset file that can't be read is an error as loud as a
broken collection.

**The migration** absorbs an article only when it stands right before the token.
In `a kommutatív [3]` the article belongs to the adjective and stays in the text.
The site already capitalizes a reference that opens a sentence, so `A` and `Az`
need no templates of their own. The 15 mismatches are fixed in the content, each an
intended change.

This adds up to one template per case key again, so the family could reach 50 to 60
templates. Only the cases that occur with an article get a `the-` template. The
migration counts them in step 4b.

Options that were considered for where the article comes from:

| Option | Effect | Verdict |
|---|---|---|
| An `article` field on the variant, with a letter rule in code as the default | The override sits with the term. But `the()` has to read a label, it can't see which case form is rendered, and the rule for each locale is code. | No |
| A ruleset per locale that `the()` applies to plain text | Reads the rendered form, moves the numeric rule out of the code, and a new special case is a content change. A special case is a rule for a string, not a setting on one term. | This plan |

A ruleset is a general thing: a named, ordered list of rules for one locale. A
second builtin with its own ruleset, such as an indefinite article for English,
needs no new mechanism. Nothing is built for that now.

### The inserted term

`display`, the text shown at `[[term-key]]`, stays as written. It is one sentence
fragment per term, used once, and 45 of the 302 mark several parts
(`[univerzális álprím]nek vagy [Carmichael-szám]nak`). A template would save
nothing there. Nothing compares it with the term's variants either (decision 8).

### Harvesting the forms

The content already holds every form it needs. For a citation `[3]e` with
`text: egységelem`, the link text is the base and the ending is the suffix. For
`text: '[kongruenciá]val'` the brackets give the same split. So the migration reads
the forms from the text and writes them into the terms. What it can't know by
itself is two things, and each gets a reviewed data file:

- **Which variant a link text belongs to.** `egységelem` is a variant's canonical
  word. `magját` is the accusative of the possessive of `mag`, or a variant of its
  own. One row per distinct pair of term and link text, 912 rows, of which 230 are
  the canonical form or a synonym and fill themselves in.
- **Which case an ending is.** One row per distinct ending, 297 rows, with an
  override per term where an ending is ambiguous (`i` is a plural possessive on one
  word and an adjective suffix on another). A row says a case key, or "leave in the
  text".

Two forms of one variant and case that differ stop the script. That is how the
typos surface (`kongurenciát` against `kongruenciát`), and each is fixed in the
content as an intended change.

### Link boundary

Templates built on `base` and `suffix` put the ending after the link. That matches
the 6,360 endings typed after the token and the 58 bracketed stems. A reference
whose whole inflected word is the link today (`kongruenciát`) becomes
`[kongruenciá]t`: the text is the same and the link is one or two letters shorter.
The claim noun plan made the same move (its decision 5). Each such reference is an
intended change in the equivalence check, listed by rule.

### Validation

The build fails on:

- a term with `canonical` or `synonyms` at its own level, the shape before this
  plan, or without `default` and `variants`;
- a `default` that isn't one of the term's variants, a variant key that isn't
  kebab-case, a variant without `canonical`, a case key the file's locale doesn't
  declare in `cases`, and a case without `base`;
- two variants of one term with the same canonical word;
- a `variant` on an item whose target isn't a term, or on a `text` item;
- a list template that accepts `term`;
- a `variant` the target term doesn't have;
- a ruleset file that isn't a list of rules: an unknown key, a rule without
  `if` or `then`, an `if` other than `starts-with`, `regex` and `always`, `params`
  that don't fit the condition, a pattern that doesn't compile, or a rule after an
  `always` rule;
- a template that calls `the()` in a locale with no `definite-articles` ruleset;
- a string given to `the()` that no rule matches;
- a template that reads a case the target's variant doesn't define, whether the
  target is a term, an entity or a claim.

`check-refs.mjs` warns, and doesn't fail, on a variant no reference uses and on a
`text` item whose text is exactly a variant's canonical word.

### Editor

**The terms panel goes, and a term is edited in a popup.** Today a term is a
`[[term-key]]` marker typed into the text, shown in gold, and its fields are a row
of a table in the bottom pane (`media/src/editor/TermsPanel.tsx`, in
`EditorTabs.tsx` and `BottomPane.tsx`, whose only tab it is). The table can't hold
variants and their cases, and the references panel has already gone the same way.
So the bottom pane is removed, and the term gets a popup built like the reference
popup (`ReferencePopup.tsx`, `ReferencePopupProvider.tsx`, `referencePopupState.ts`,
`referencePopupPlacement.ts`).

**Inline display.** An inserted term shows as its rendered `display` in gold, with
`[...]` around each bold-italic part, such as `[univerzális álprím]nek vagy
[Carmichael-szám]nak`. It is one atomic unit, as a reference is: the caret steps
over it and a selection can't start or end inside it. The author no longer sees or
types `[[term-key]]`.

**The term lives in its token, and the map is written on save.** In the editor's
in-memory model the token holds the term: key, slug, display and variants. On load
the editor turns each `[[term-key]]` and its `terms` entry into a token, and on
save it writes the `terms` map from the tokens in the text. A term is inserted
exactly once, so the token and the term are the same thing, and what changes the
text handles the term with no extra bookkeeping:

- deleting the token, alone or inside a selection or a deleted block, removes the
  term;
- undo and redo restore it with its variants;
- cut and paste move it, within a file or into another definition, theorem, proof
  or remark;
- a pasted copy whose key the file already has becomes plain text, since a second
  insertion of one term is an error.

The hooks that keep the map in step with typed markers today
(`hooks/useBracketLifecycle.ts`, `hooks/useTermEditing.ts`, `bracketScan.ts`) are
replaced by this.

**Terms on a proof.** The content model and the site allow a term on a proof, but
the editor can't define one, and no proof has one today. Its `Proof` has no `terms`
(`src/content/model.ts`), `ContentProofData` and `SaveProofObjectRequest` carry
none (`src/protocol/contentTypes.ts`), the loader doesn't read them, the save
leaves a proof's `terms` in the file untouched as an unmodelled field
(`src/handlers.ts`), and `referenceChoices.ts` offers the terms of definitions,
theorems and remarks only. This plan closes that gap, so a term such as the
Euclidean algorithm can be defined in the proof that introduces it. A proof gets
terms everywhere a remark has them: the model, the protocol, the loader, the save,
the term popup and the reference targets.

**Creating a term.** Typing `[` opens the reference popup, as today, and inserts
nothing. Typing `[` again, while that popup is open and its search box is empty,
switches to the term popup. Confirming inserts the finished token at the caret, and
Escape closes the popup and leaves the text unchanged. Where terms can't be defined,
in a chapter, a section or a standalone item, the second `[` does nothing. Inside `$...$` neither bracket opens a popup.

**Editing a term.** Clicking a term token opens the same popup with its details.
F2 on the token next to the caret, or Enter on a selected one, opens it from the
keyboard. Selecting a term in the sidebar goes to its token.

**The popup holds:**

- the key, the slug and the display. The slug keeps following the default
  variant's word until the author changes it, as it follows `canonical` today;
- the variants, one line each: the word, a "listed in the glossary" switch, a
  default marker and the number of cases. Opening a variant shows its cases as
  rows of base and suffix, with the case keys the locale declares to pick from.
  A variant's key is generated from its word;
- how many references in the loaded content name the term and each variant, so the
  author sees what a rename or a removal would break. Removing a variant that
  references use is blocked, and so is deleting a term that is referenced from
  another file, with the count shown.

A term with many variants makes a long form. The popup keeps the reference popup's
placement rules, never covers its token, and scrolls inside.

**Reference popup** (`media/src/editor/referencePopupModel.ts`). A term hit
inserts a `text` item today, with the link text the author searched by, taken from
the texts the loaded references use (`texts` on `ReferenceTargetChoice`). It
becomes: search over the variants' words, the hit selects the term and the variant,
then the template list with each case rendered for that variant, most used first,
with the bare word preselected. Cases the variant lacks are shown disabled with an
"add this form" action. The `texts` field goes away.

**Adding a form** from the reference popup opens the term's popup at that variant
and case. When the term is in another file, it opens the owning entity first, so
the change is saved with that entity. The editor doesn't write the other file
behind the author's back.

- **Loader and writer** (`src/content/loader.ts`, `src/content/writer.ts`,
  `src/protocol/contentTypes.ts`). `ContentTerm` gains the variants and loses
  `canonical` and `synonyms`. The outline the editor builds carries the variants,
  so the shared `buildContext` renders the previews with no term logic in the
  editor.
- **Rulesets.** The editor reads `content/rulesets` from the content workspace,
  passes the rulesets to the shared engine, and reloads them when a file changes,
  as it does for the collection. A ruleset file it can't read is reported with a
  pop-up, like a collection problem.
- **Errors.** An unknown `variant`, a missing case and a string no article rule
  matches show where the other reference errors show.

A helper that proposes the forms of a new variant from its word is left out of this
plan. See question 7.

## Steps

### 1. Term variants in the model and the loader (services)

`TermDefinition` in `apps/website/lib/content/types.ts` gains `default` and
`variants`. `toTermMap` in `loader.ts` validates the map for the first time and
returns the normalized term: the variants, and the derived `canonical` and
`synonyms`. It rejects the old shape. Put the reader and
its checks in `packages/content-model`, next to `labels.ts`, so the content checker
and the editor use the same code. Unit tests for the shape and every validation
error above that needs no reference.

No page changes in this step.

### 2. Cases, context and the `variant` key (services)

- `validateLabelRegistry` in `packages/content-model/src/labels.ts` drops the
  "missing case" error and keeps the rest: a variant may define only declared
  keys, and each defined case has a `base`. Update the comment at the top of the
  file, `packages/content-model/test/labels.test.ts` and
  `apps/website/test/labels.test.mjs`, which assert the old rule.
- `OutlineEntity.terms` carries the variants. `outlineEntity` fills them, and
  `positions.ts` reads the keys from the new shape.
- `ReferenceItem` in `packages/display-templates/src/references.ts` gains `variant`,
  `REFERENCE_KEYS` lists it, and the reader applies the item rules above. The
  collection reader in `collection.ts` rejects a list template that accepts `term`.
- `buildContext` takes the variant and adds `label` to a term target. The term
  shape in `check.ts` declares it. `packages/display-templates/test/context.test.ts`
  compares the two, so it fails until both change.
- `resolveReference` reports a missing case and an unknown variant with the term
  and the variant named.
- Rulesets, in `packages/display-templates`: a reader that checks a parsed ruleset
  file and a function that applies a ruleset to a string. `the()` in
  `expression.ts` loses its number logic and applies the `definite-articles`
  ruleset of the template's locale. A builtin gets only its arguments today, so
  the engine binds the rulesets when it resolves a template: `resolveReference`
  takes them in its options, and so does `resolveTemplate`, which `graph.ts` also
  calls for a figure's `self-reference`.
- The loader reads `content/rulesets/{ruleset-name}.{locale}.yaml` where it reads
  the collection (`loader.ts`), and the build fails on a bad file.
- The content checker exports the ruleset reader and the apply function for
  step 5.
- This step needs `content/rulesets/definite-articles.hu.yaml` to exist, with the
  number rules, or every existing `the()` call fails. Add the file on the content
  branch in the same step.
- Bump `RAW_GRAPH_VERSION`, 7 on this branch, since the raw entries change.
- Regenerate `packages/content-checker/content-checker.mjs` and commit it with the
  step. The checker also exports the case keys a template reads from
  `target.label`, which step 5 needs.

### 3. Docs (services)

Update `docs/content-site-and-static-generation.md` and `docs/i18n-design.md` where
they describe terms, labels and reference templates, including the rule that every
variant defines every case, which no longer holds.

### 4a. Words: variants and the bare template (content repo)

A one-off script, repeatable like the earlier ones, with its reviewed data file:

- drafts the data file: per term, the variants (the canonical form as the default,
  the synonyms with `synonym: true`), and per distinct link text the variant it
  belongs to. It fills in the 230 exact matches and proposes the rest by the
  longest shared stem;
- after the review, rewrites every `terms` entry to the new shape, without cases;
- adds `term-label` to the collection;
- rewrites each reference whose link text is exactly a variant's canonical word to
  `{ display: term-label, target }`, with `variant` unless it is the default.

Everything else stays a `text` item for 4b. The script stops if a rewritten
reference would render different text. No page changes in this step, so the
equivalence check must come out identical, with nothing listed as intended.

### 4b. Cases (content repo)

- Move the parameters out of the links (see [Math in a name](#math-in-a-name)):
  the script rewrites the body so the parameter is plain text next to the token,
  and the reference names the short variant.
- Review the endings file: each of the 297 endings gets a case key or "leave in the
  text". This review decides the new case keys, which are added to `cases` in
  `labels.json` in services. No label variant has to define them.
- The script harvests the forms (see [Harvesting the forms](#harvesting-the-forms)),
  writes each variant's `cases`, adds one template per case key in use, rewrites
  the references to them and removes the absorbed ending from the body.
- It covers the three places an ending lives today: after the token, inside the
  link text, and after a bracketed stem.
- It moves an article that stands right before the token into a `the-term-label`
  template, and lists the 15 mismatches for a content fix. It stops on a form no
  rule matches, and the fix is a rule in `definite-articles.hu.yaml`, reviewed
  like the other data.
- It stops on two different forms for one variant and case, and on a rewritten
  reference whose page text changes.

Update the "Terms System", "References System" and "Labels System" sections of
`docs/content-model.md`, the content repo's `CLAUDE.md`, and
`.claude/skills/link-references/SKILL.md`, whose inflection rules this step
replaces. Describe `content/rulesets` there too: the folder, the file naming, the
rule format and what `the()` does with it, in place of today's note that `the()`
reads a leading integer.

### 5. Content-side check (content repo)

`scripts/check-refs.mjs` reads terms line by line (`scanMap(lines, 'terms', 'slug')`)
and resolves targets itself, so the term checks are written in the script:

- the term shape, through the reader from step 1, which arrives in the regenerated
  checker;
- `variant` names a variant of the target term;
- every case the item's template reads is defined on the target's variant, using
  the case keys the checker reports for a template. This covers a term's chosen
  variant, an entity's `label` and a claim's parent's `claim-label`, since the
  registry no longer guarantees the label ones;
- `content/rulesets` is not content: the scripts that walk the tree skip it as they
  skip `content/display-templates`;
- the ruleset files, with the reader from the checker, on a whole-tree run or when
  given a ruleset file, as for the collection;
- a warning for a variant form that no `definite-articles` rule matches. It is a
  warning because the form fails the build only when a `the-` template renders
  it, which the script doesn't resolve;
- the two warnings under [Validation](#validation).

The line scanner has to keep working with variants nested under a term. Check that
`--fix`, which moves reference lines, leaves `variant` on its item.

`ref-check.yml` downloads the checker and the registry from services
`stable/staging`, so a content pull request that uses the new shape fails there
until the services change reaches that branch, as for the rest of
`references-refactor`.

### 6. Output equivalence check

Reuse `docs/plans/centralize-display-templates/equivalence` with a mode for each
content step and an intended-changes file next to this plan.

- 4a: identical, no intended change. Also compare the glossary rows, the term panel
  names and the JSON-LD `name` and `alternateName` of every term, since `canonical`
  and `synonyms` are now derived.
- 4b: the page text is identical everywhere. The intended changes are the link
  boundaries that move, checked by rule (the link text shrinks to the base and the
  following text grows by the suffix), the links that shrink to the variant when a
  parameter moves out, and the typos fixed, each listed with the
  text before and after.

A difference that isn't listed is a migration bug, and a listed change the diff
doesn't produce fails the check too.

### 7. Editor (editor repo)

As under [Editor](#editor), in this order:

1. The loader, the writer and the protocol types, with terms on a proof.
2. Term tokens: the inline display, the atomic token and the map written on save,
   with the hooks they replace removed.
3. The term popup, opened by the second `[`, by a click, by F2 and by Enter.
4. Remove `TermsPanel.tsx`, `EditorTabs.tsx` and `BottomPane.tsx`, and what only
   they use.
5. The reference popup: variants and case previews, and "add this form".
6. The rulesets.

Update `docs/extension-messaging.md` and `README.md`, which describe `ContentTerm`,
`texts` and the terms panel.

Add the checks that need a real VS Code window to
`docs/plans/centralize-display-templates/editor-manual-tests.md`: the second `[`
opens the term popup and inserts nothing until confirmed, a term defined in a proof
is saved, survives a reload and is offered as a reference target, a term token is atomic
and deleting it removes the term, undo brings it back with its variants, a variant
is added, renamed and removed, a term hit picks the variant, the case previews follow
the variant, a missing case leads to the term, and a changed ruleset file changes
the articles in the previews. The editor watches `display-templates.*.yaml` in
`src/extension.ts` and finds the file through `src/content/displayTemplates.ts`.
The rulesets get the same two things.

## Delivery

A branch called `centralize-term-forms` in each of the three repos, off that repo's
`references-refactor`.

Each piece of work is implemented by its own sub-agent, in the waves under
[Parallel work](#parallel-work). A sub-agent doesn't commit. The main session reviews its work: it
reads the diff against this plan, and runs the tests, the checks and, for a content
step, the equivalence check. It sends problems back to the sub-agent or fixes them.

If the review leaves no open question, the main session commits the piece, one
commit per piece and per repo, pushes it to `centralize-term-forms`, and starts
what that piece unblocks. It asks for approval only
when a question is still open after the review: a decision this plan doesn't make,
a deviation from the plan, or a check that fails for a reason the step can't fix.
The reviewed data files of steps 4a and 4b are such questions by nature, so those
two steps always stop for the review of their data.

No branch is merged without approval.

The branches merge back into `references-refactor` once the whole plan is
implemented, and the work ships in that release with the label, template and claim
noun changes. Backmerge `references-refactor` into `centralize-term-forms` in each
repo while the work is in progress, so the final merge is small.

The order inside the release is unchanged: services first, then content. Neither
side works with the other's old state: new content fails the build on old services
(the template check rejects `target.label` on a term), and old content fails it on
new services (the loader rejects `canonical` and `synonyms`). The release runbook
of the display templates plan already deploys the two together.

The same holds on the branches. From step 1 on, the services branch builds only
against content that has run step 4a, and 4a needs step 2 for `term-label`. See
[Parallel work](#parallel-work) for how the steps are verified until then. The "before"
side of the equivalence check is built from the two `references-refactor` branches.

No version bump. The release already carries website 2.4.0 (2.3.2 is the last tag)
and editor 2.0.0 (1.3.0 is the last tag).

## Parallel work

The three repos are separate checkouts, so work in different repos never collides.
Every commit lands on `centralize-term-forms`, and there is no other lasting branch.
Inside one repo, two sub-agents that run at the same time and change different files
share the checkout. Two that may change the same file can't, so each of those gets
a temporary git worktree, a second working copy of the same repo. After its review
the main session commits that work onto `centralize-term-forms` and removes the
worktree. The commits land in dependency order, so the branch builds at each one.

What limits the speed is the review of the data files, by a person, and the sub-agents
are fast next to it. So the drafts of those files come first.

What depends on what:

- Step 2 splits in two. **2a** is the part that needs nothing from step 1: the sparse
  case rule for labels, the ruleset reader, `the()` and the loader reading
  `content/rulesets`. **2b** is the part that needs step 1: the variants on
  `OutlineEntity`, the `variant` key, `label` in the context and the errors of
  `resolveReference`. 2b ends the step: it bumps `RAW_GRAPH_VERSION` and regenerates
  the checker once, since a generated file merges badly.
- `definite-articles.hu.yaml` is needed by 2a and touches nothing else in the content
  repo.
- The drafts of the 4a data file and the 4b endings file read today's content and
  need no services change. The 4a rewrite needs step 1 for the term shape and 2b for
  `term-label`. The 4b rewrite needs the reviewed 4a data, the reviewed endings and
  the rewritten 4a content.
- The 4a and 4b rewrites touch most content files. Nothing else edits content YAML
  while one of them runs. Step 5 edits `scripts/check-refs.mjs` only, so it can.
- Step 5 needs the checker that 2b regenerates. Its checks are verified against
  content after 4a.
- Step 6 is tooling under `docs/plans`. Each mode is written before the content step
  it verifies.
- The editor bundles `content-model` and `display-templates` from a services
  checkout (`scripts/services-dir.js` in the editor repo), so part 1 of step 7 needs
  step 1, and parts 5 and 6 need step 2. Parts 2, 3 and 4 change the same webview
  files and run one after the other. Part 6 is host code and runs beside them. Part 5
  runs beside them too, apart from the path from a missing case to the term popup,
  which waits for part 3.

The waves:

| Wave | Starts when | Services | Content | Editor |
|---|---|---|---|---|
| 1 | at once | step 1; 2a; the 4a mode of step 6 | `definite-articles.hu.yaml`; the draft of the 4a data file; the draft of the 4b endings file | |
| 2 | step 1 is committed | 2b | | part 1 of step 7 |
| 3 | 2b is committed | step 3; the 4b mode of step 6 | step 5 | parts 2 to 4 in a row; part 5; part 6 |
| 4 | 2b is committed and the 4a data is reviewed | | the 4a rewrite, then its equivalence check | |
| 5 | 4a is committed and the endings are reviewed | the new case keys in `labels.json` | the 4b rewrite, then its equivalence check; the content docs | the manual tests, against migrated content |

Wave 1 hands over both drafts, so the two reviews can run while waves 1 to 3 are
built. Waves 3 and 4 overlap.

Two things stay serial on purpose. Step 1 and 2a both change `loader.ts`, in
different places, so they are the one pair in wave 1 that needs worktrees, and the
main session combines the two changes to that file. And the services branch
doesn't build a site between the commit of step 1 and the end of 4a, because the
loader rejects the old term shape, so steps 1, 2a and 2b are verified by their unit
tests and the site build is verified once, in wave 4.

## Non-goals

- Templating the `display` of an inserted term.
- List templates for terms.
- Generating Hungarian forms in the build. The forms are data, harvested once and
  then typed by the author.
- Template arguments for names with a parameter in them (question 6).
- Changing what the glossary lists. The migration marks exactly today's synonyms as
  `synonym: true`. Promoting a short name to a listed synonym is a content decision
  for afterwards.

## Questions

| # | Question | Proposal |
|---|---|---|
| 1 | Does this ship with `references-refactor` or as the release after it? | Decided: with it. The work branches off `references-refactor` and merges back once finished. |
| 2 | One step or two for the content | Decided: two. 4a changes no page and removes the literal text from at least 8,018 references, the ones that write the canonical form or a synonym. 4b carries all the review risk. |
| 3 | What a variant key is | Decided: the Hungarian slug of the variant's canonical word. A variant is a word of one locale, and an English file may need variants of its own, depending on how its references are worded. |
| 4 | One template per case, or a `case` field on the item | Decided: one template per case, as decision 4 of the display templates plan has it. |
| 5 | Which endings get a case key | Decided in the 4b review of the endings file, ending by ending. The draft's starting point: an ending shape used by 20 citations or more gets a key, and the rest stay after the token. |
| 6 | The 295 references with math in the link text | Decided: a fixed symbol is part of a variant. A parameter moves out of the link, so the reference renders the short variant and the link gets shorter (`modulo $p$ [maradékosztály]`). No template argument. |
| 7 | A helper that proposes the forms of a new variant | Decided: not in this plan. Vowel harmony and stem changes make it wrong often enough that the author has to check every form anyway. Revisit after the editor work, with the harvested forms as test data. |
| 8 | Warn when a term's `display` matches none of its variants | Decided: no. `display` stays free text, with no check against the variants. |
| 9 | Short case notation, such as `acc: kongruenciá\|t` instead of `{ base, suffix }` | Decided: no. One shape for labels and terms, and the editor writes it. |
| 10 | Are derived words (`kongruens`, `generálható`) variants of the term, or should some become terms of their own | Decided in the 4a review of the data file, row by row. The draft proposes a variant. A word that names a different concept is a content fix: a new term and retargeted references, listed as intended changes. |
| 11 | English locale, planned for H1 2027 | Decided: nothing to do now. This work makes an English locale possible and doesn't create it. A translated file declares its own variants, and English terms mostly need `pl` and nothing else, which the sparse rule allows, and the `en` label variants define only the cases English templates use. The `en` collection gets its own term templates, and `definite-articles.en.yaml` is one rule, `{ if: always, then: the }`. |
| 12 | Does the template write the article before a term | Decided: yes. `the()` takes plain text and applies the `definite-articles` ruleset of the template's locale, from `content/rulesets/{ruleset-name}.{locale}.yaml`. Conditions are `starts-with`, `regex` and `always`, the first match wins, and the Hungarian ruleset has no catch-all, so an unmatched string fails the build. No `article` on a variant. |
| 13 | How the editor edits a term | Decided: in a popup like the reference popup, opened by a second `[`. The terms panel and the bottom pane go. The term token is atomic and shows the rendered `display`. The editor supports terms on a proof. |
| 14 | Deleting a term that another file references, or a variant that references use | Decided: blocked, with the number of references shown. |
