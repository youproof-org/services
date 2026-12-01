# Output equivalence check

The scripts for step 6 of [plan.md](../plan.md). They reuse `build.sh` and `layer2.mjs` from
[the entity labels check](../../centralize-entity-labels/equivalence/README.md) and replace layer 1,
which keyed a reference by its name and can't follow a reference that has no name any more.

| File | What it does |
|---|---|
| `layer1.mjs` | Dumps every reference occurrence keyed by source file and position (`ref <file>#<n>`, the n-th token the site reads in the file), with its targets and resolved segments, each file's text with the references filled in, the backlink trees, and per knowledge-base node the label, title, row lines, reference panel order and titles, claim panel titles and structured data, and per term its glossary rows, term panel title and `DefinedTerm` name and `alternateName`. It also records the label registry's claim type. |
| `layer1-diff.mjs` | Compares two dumps. `step4`: occurrences and texts identical except the entries in `step4-intended-changes.json`, backlink counts checked by rule in both builds. `step4a`: the differences are exactly the step 4a manifest's places, backlinks identical. `claim-nouns`: see [Claim noun registry](#claim-noun-registry). `term-forms-4a`: see [Term forms, step 4a](#term-forms-step-4a). |
| `step4-intended-changes.json` | The one step 4 text change the migration recorded: a lemma's inessive taken from the label. |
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
