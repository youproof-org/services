# Output equivalence check

The scripts for step 6 of [plan.md](../plan.md). They reuse `build.sh` and `layer2.mjs` from
[the entity labels check](../../centralize-entity-labels/equivalence/README.md) and replace layer 1,
which keyed a reference by its name and can't follow a reference that has no name any more.

| File | What it does |
|---|---|
| `layer1.mjs` | Dumps every reference occurrence keyed by source file and position (`ref <file>#<n>`, the n-th token the site reads in the file), with its targets and resolved segments, each file's text with the references filled in (`marked`, and `shown` with a reference that starts a sentence capitalized), the backlink trees, and per knowledge-base node the label, title, row lines, reference panel order and titles, claim panel titles and structured data, and per term its glossary rows, term panel title and `DefinedTerm` name and `alternateName`. It also records the label registry's claim type. |
| `layer1-diff.mjs` | Compares two dumps. `step4`: occurrences and texts identical except the entries in `step4-intended-changes.json`, backlink counts checked by rule in both builds. `step4a`: the differences are exactly the step 4a manifest's places, backlinks identical. `claim-nouns`: see [Claim noun registry](#claim-noun-registry). `term-forms-4a`: see [Term forms, step 4a](#term-forms-step-4a). `term-forms-4b`: see [Term forms, step 4b](#term-forms-step-4b). `term-variants-audit`: see [Term variants audit](#term-variants-audit). |
| `step4-intended-changes.json` | The one step 4 text change the migration recorded: a lemma's inessive taken from the label. |
| `term-forms-4b.test.mjs` | Runs the `term-forms-4b` mode on small synthetic dumps and content data. |
| `term-variants-audit.test.mjs` | Runs the `term-variants-audit` mode on small synthetic dumps and audit data. |
| `layer2-classify.mjs` | Sorts the files of a `layer2.mjs` report into kinds of difference and lists the rest. |
| `scss-stub.mjs` | Lets `layer1.mjs` load `ReferencePanel.tsx`, which imports a CSS module. |

## Inputs

| Run | Base | Candidate |
|---|---|---|
| Step 4 | services `a52d905` + content `b4a3747` | services `references-refactor` + content `279f341` |
| Step 4, before the cleanup | services `a52d905` + content `a844bb1` | the same |
| Step 4a | services `references-refactor` + content `7204246` | services `references-refactor` + content `references-refactor` |

Check each one out as a detached worktree outside both checkouts, and copy the main services
tree's `apps/website/.env.local` into each services worktree. `build.sh` installs dependencies
in a fresh worktree.

## Layer 1

`G` is `packages/display-templates/src` of a services checkout with the list format. Both builds
find their tokens with that one grammar, which still reads the old `[key]` token.

```sh
E=$PWD
(cd $W/svc-base/apps/website && CONTENT_DIR=$W/content-base/content node --import tsx \
  --import ./test/support/register.mjs --import $E/scss-stub.mjs $E/layer1.mjs $G $W/l1-base.json)
node layer1-diff.mjs $W/l1-base.json $W/l1-cand.json step4 step4-intended-changes.json
node layer1-diff.mjs $W/l1-base.json $W/l1-cand.json step4a <step 4a intended-changes.json>
```

For the base before the cleanup, set `CLEANUP` to a JSON file that maps `b4a3747` to the files it
changed, so their differences are attributed to that commit.

## Layer 2

Build each pair with `build.sh`, run a control (the base built twice) and then `layer2.mjs`, and
classify the report:

```sh
OUT_A=$W/out-base OUT_B=$W/out-cand node layer2-classify.mjs $W/l2.json step4a <manifest>
```

For step 4, the backlink counts change on every knowledge-base page by design and layer 1 checks
them. To see everything else, build both sides a second time with the count in
`buildBacklinkIndex` (`lib/content/graph.ts`) pinned to one per source and target
(`existing.count = 1`), and compare those builds. Only the backlinks, term and claim panels read
`graph.backlinks`, so the files that differ only between the pinned and unpinned builds hold
backlink differences and nothing else. Revert the edit after building.

When done, remove the worktrees with `git worktree remove`.

## Claim noun registry

Step 6 of [the claim noun plan](../../claim-noun-registry/plan.md) adds a `claim-nouns` mode to
`layer1-diff.mjs`. Its intended changes are in
[`claim-noun-registry/intended-changes.json`](../../claim-noun-registry/intended-changes.json),
which `claim-noun-registry/make-intended-changes.mjs` writes from the base dump and the content
migration's dry run (`scripts/migrate-claim-labels.mjs --report`, its JSON). The dry run only
names the places. Every `after` in the file is checked against the candidate's renders.

| Entry | Rule |
|---|---|
| `references` | A reference at a base position renders `before` in the base and `after` in the candidate, with the same targets and links: the 21 minority references (`noun`), the 12 boundary moves (`boundary`) and row 9 (`template swap`). |
| `textEdits` | Text between two references rephrased in the manual review. `before` must lie in exactly one stretch of the base text. |
| `places` | A chain place becomes one item with the same targets that renders `after`. Rows 3 and 6 keep their text (`keepsText`), so only the item count changes. Rows 1 and 2 reorder. Later occurrences in the file are compared by position past the place, as in `step4a`. |
| `claimLabels` | The entity declares this `claim-label`. Its claim panel titles must be the index and the variant's canonical noun from the candidate's registry, and a reference panel that names one of its claims must use the same title. |

Everything else must be identical, including backlinks. An entry the candidate doesn't show
fails as `intended entry not produced`, so the file can't list more than what changed.

`layer1.mjs` reads the claim panel title through `kbClaimTitle` (`lib/content/graph.ts`) where it
exists and through the `kbPanelClaim` locale label before, and the registry from
`lib/i18n/labels.json` or `entity-labels.json`. So it runs on both services versions.

| Run | Base | Candidate |
|---|---|---|
| Claim nouns | services `references-refactor` + content `c9ed62d` | services `claim-noun-registry` + content `claim-noun-registry` |

`build.sh` runs the website's postinstall, which needs `dvisvgm` on `PATH`
(`/Library/TeX/texbin` on macOS). A dump taken before `build.sh` has no
`.generated/content-lastmod.json`, so `layer1-diff.mjs` ignores whether `dateModified` is there.

```sh
P=../../claim-noun-registry
node $P/make-intended-changes.mjs $W/l1-base.json <dry-run.json> $P/intended-changes.json
node layer1-diff.mjs $W/l1-base.json $W/l1-cand.json claim-nouns $P/intended-changes.json $W/l1-report.json
# control: fails only with "not produced" entries
node layer1-diff.mjs $W/l1-base.json $W/l1-base.json claim-nouns $P/intended-changes.json
```

For layer 2, build the base twice and the candidate once with `build.sh`, compare the two base
builds with `layer2.mjs` as a control, then compare base and candidate and classify the report:

```sh
L1_BASE=$W/l1-base.json L1_CAND=$W/l1-cand.json OUT_A=$W/out-base OUT_B=$W/out-cand \
  node layer2-classify.mjs $W/l2.json claim-nouns $P/intended-changes.json $W/l2-classified.json
```

In this mode `layer2-classify.mjs` builds the page text changes from the two layer 1 dumps. It
cuts each changed stretch of a file to the words that differ, plus up to 25 characters on each
side within the block and outside any formula, so a change applies only where its own sentence
is. It compares link targets over the whole page, because a span cut inside a reordered list
holds part of an href. It treats a claim panel title in a payload as one token, since layer 1
checks those titles. It doesn't check link boundaries, and layer 1 does.

## Term forms, step 4a

Step 6 of [the term forms plan](../../centralize-term-forms/plan.md) adds a `term-forms-4a` mode to
`layer1-diff.mjs`. Step 4a changes no page, so its intended-changes file,
[`centralize-term-forms/intended-changes-4a.json`](../../centralize-term-forms/intended-changes-4a.json),
is an empty list, and an entry in it fails the check.

Everything in the two dumps must be identical: every occurrence and its links, every file's text,
the backlinks, and every other entry. Since `canonical` and `synonyms` become derived from the
variants, `layer1.mjs` also captures, for every term on a knowledge-base page:

| Entry | Read from |
|---|---|
| `glossaryRows <href>` | the term's rows from `glossaryRows` (`lib/content/glossary-rows.ts`) over `graph.glossary` |
| `glossaryOrder` | every glossary row in page order, as name, owner and term key |
| `termPanelTitle <node> <term>` | the texts of `TermPanelTitle` (`components/kb/panels/TermPanel.tsx`): the canonical form, the synonyms label and the synonyms |
| `definedTerm <node> <term>` | `name` and `alternateName` of the term's `DefinedTerm` in `kbEntityStructuredData` (`lib/content/structured-data.ts`) |

The mode reports how many terms each dump covers and fails when the three entries don't cover the
same terms. A difference in one of them is named by its kind, such as `term panel title differs`.
`layer1.mjs` calls `TermPanelTitle` with `{ locale, term }`, so if the candidate changes that
component's props, the call changes with it.

| Run | Base | Candidate |
|---|---|---|
| Term forms 4a | services `references-refactor` + content `references-refactor` | services `centralize-term-forms` + content `centralize-term-forms` |

```sh
P=../../centralize-term-forms
node layer1-diff.mjs $W/l1-base.json $W/l1-cand.json term-forms-4a $P/intended-changes-4a.json $W/l1-report.json
```

For layer 2, build and compare as for the other runs, and classify with `step4a` and no manifest.
No file may be left unexplained. With no manifest, `converted` only says that a page's plain text
and link targets are the same, so any kind other than `separators` is a difference to read:
layer 1 checks the link boundaries and the term entries, and layer 2 has no rule for them.

```sh
OUT_A=$W/out-base OUT_B=$W/out-cand node layer2-classify.mjs $W/l2.json step4a - $W/l2-classified.json
```

## Term forms, step 4b

Step 6 of [the term forms plan](../../centralize-term-forms/plan.md) adds a `term-forms-4b` mode to
`layer1-diff.mjs`. Its intended changes are in
[`centralize-term-forms/intended-changes-4b.json`](../../centralize-term-forms/intended-changes-4b.json),
which `centralize-term-forms/make-intended-changes-4b.mjs` writes from the content repo's reviewed
migration data, `scripts/migrate-term-forms.fixes.yaml` and `scripts/migrate-term-forms.variants.yaml`.
The mode runs the same generator on `CONTENT_SCRIPTS` and fails when the result isn't the file, so
the file can't drift from the data the rewrite reads.

| Entry | From | Rule |
|---|---|---|
| `fixes` | a `fix` entry of the fixes file | At the reference's first link, the base text reads `written` and the candidate's reads `fix`. The candidate's link starts there and ends inside `fix`, with only letters or a hyphen after it. |
| `linkTextFixes` | a review row of the variants file with `fix` | The same, for every base reference of the term whose item text is the row's link text. The number of them must be the row's `refs`. |
| `splits` | a `split` entry of the fixes file | The base link's text is `written`. The candidate has two references in its place, with the entry's targets, and each link starts where its slot in `split` starts and ends inside it, with only letters or a hyphen after it. |
| `parameters` | a review row of the variants file with `math: parameter`, except `keep-text` rows | The candidate's link is the base link without `outside`. `outside` stands in the text before the link, or after the link and its ending. The number of base references must be the row's `refs`, and each one must move. |
| `articles` | an `article` entry of the fixes file with `a` or `az` | The base text right before the reference's link is the first word of `written` and a space. The candidate's reference begins with `article`, capitalized where it starts a sentence. An entry with `article: text` keeps the article in the text and lists nothing. |
| `linkGrowths` | a row of the variants file with `derived`, or whose variant's word is its link text and more (`[megoldásszám]ra` as `megoldásszámra`) | The candidate's link starts where the base link starts and grows over letters right after it, to one of `words` or its stem with a final a or e lengthened. With `refs` every base reference of the row grows; without, at least one does. |

Everything else follows one rule: the page text, with whitespace collapsed, is the base's with the
fixes applied, and every link has the same target and hrefs. The page text is each file's `shown`
text, where `layer1.mjs` capitalizes a reference that starts a sentence as `InlineText` does, so a
capital `A` that moves from the text into a reference at a sentence start reads the same. A link may only shrink to a part that
starts where it starts, with only letters or a hyphen after it (`[kongruenciát]` becomes `[kongruenciá]t`).
A link that grows, starts elsewhere or drops a word fails. A reference may also begin with the
article that stood before its token, as a `the-term-label` template renders it.

The 4a entries, glossary rows, term panel titles and `DefinedTerm` names, must stay identical. No
listed change can touch them: the fixes are in references, and a term's words aren't. Outside the
page text, a difference passes only where a listed change explains it:

- the structured data description of a page with a fix, and its `citation`, which gains the new
  target of a split;
- the reference panels and their titles, which may gain the new target of a split;
- the backlinks, citations and their counts, which may change only as the splits add a citation of
  each new target and drop one of the base target. Both dumps must pass the backlink rule.

An entry the candidate doesn't show fails as `intended entry not produced`, with the number of
places it was produced at and the number the base has.

| Run | Base | Candidate |
|---|---|---|
| Term forms 4b | services `centralize-term-forms` + content after step 4a | services `centralize-term-forms` + content after step 4b |

```sh
P=../../centralize-term-forms
node $P/make-intended-changes-4b.mjs $C/scripts $P/intended-changes-4b.json $W/l2-manifest-4b.json
CONTENT_SCRIPTS=$C/scripts node layer1-diff.mjs $W/l1-base.json $W/l1-cand.json term-forms-4b $P/intended-changes-4b.json $W/l1-report.json
# control: fails only with "not produced" entries, and with the split files' occurrence counts and citations
CONTENT_SCRIPTS=$C/scripts node layer1-diff.mjs $W/l1-base.json $W/l1-base.json term-forms-4b $P/intended-changes-4b.json
node --test term-forms-4b.test.mjs
```

`$C` is the content checkout the candidate is built from. The third argument of the generator
writes the fixes as plain-text `before` and `after` for layer 2. Classify the layer 2 report with
`step4a` and that manifest:

```sh
OUT_A=$W/out-base OUT_B=$W/out-cand node layer2-classify.mjs $W/l2.json step4a $W/l2-manifest-4b.json $W/l2-classified.json
```

Layer 2 applies each fix everywhere on a page, not at its reference, and has no rule for a split.
The three pages with a split link a target they didn't link before, so they and their payloads
stay unexplained. Read them: layer 1 checks the splits, the link boundaries and the term entries.

## Term variants audit

The content repo's term variants audit merges variants that are an inflected, conjugated or
cut-off form of a word into the variant of the word itself, and moves their references to the
lemma variant and the template of their form. `layer1-diff.mjs` checks it in a
`term-variants-audit` mode: the `term-forms-4b` rules, with its own intended changes. Those are in
[`centralize-term-forms/intended-changes-audit.json`](../../centralize-term-forms/intended-changes-audit.json),
which `centralize-term-forms/make-intended-changes-audit.mjs` writes from the review the audit
drafted, `scripts/audit-term-variants.review.yaml`, and the answers that decided it,
`scripts/audit-term-variants.answers.json`. As in step 4b, the mode runs the generator on
`CONTENT_SCRIPTS` and fails when the result isn't the file.

| Entry | From | Rule |
|---|---|---|
| `fixes` | a misspelled form whose review decision is `fix` | As the step 4b `fixes`, at each reference the review lists for the form. |
| `headwords` | an accepted merge that changes the default, or merges a synonym into a new variant | The old word becomes the new one, as a whole string, in the term's glossary rows, term panel title, `DefinedTerm` and the reference panel titles that name it, and in the structured data. In the glossary order, only the term's own row is renamed, and the rows may reorder. Each headword must show in the term's glossary rows. |
| `linkGrowths` | an accepted reference whose base link ends inside the word its new form links, as a cut-off stem does (`[gyűrűaxióm]a` as `[gyűrűaxióma]`) | As the step 4b `linkGrowths`, with `refs`. |
| `quoteMoves` | a hand-written answer with `wrap`, whose quoted variants merge into a plain one | Every base reference of the term whose link is wrapped in the quote: the candidate's link starts after the opening quote and ends inside the word, with only letters and the closing quote after it. With `article`, a reference that rendered the article before its link renders it no more, and the article stands in the text. |

The page text must be identical apart from the fixes, and every other link must keep to the
boundary rule. A rejected term lists nothing, so any change to it fails.

| Run | Base | Candidate |
|---|---|---|
| Term variants audit | services `centralize-term-forms` + content `1072d49` | services `centralize-term-forms` + content `6ad588a` |

The base content is the commit before the rewrite. Export it with `git archive` and run
`layer1.mjs` on each content tree as above, from the services checkout's `apps/website`.

```sh
P=../../centralize-term-forms
node $P/make-intended-changes-audit.mjs $C/scripts $P/intended-changes-audit.json
CONTENT_SCRIPTS=$C/scripts node layer1-diff.mjs $W/l1-base.json $W/l1-cand.json term-variants-audit $P/intended-changes-audit.json $W/l1-report.json
# control: fails only with "not produced" entries, the fixes and the quote moves
CONTENT_SCRIPTS=$C/scripts node layer1-diff.mjs $W/l1-base.json $W/l1-base.json term-variants-audit $P/intended-changes-audit.json
node --test term-variants-audit.test.mjs
```
