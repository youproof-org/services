# Editor manual tests

Checks for editor 2.0.0 that the automated tests can't make, because they need a real
VS Code window. Run them before the release, in an editor built from the
`references-refactor` branches of editor and services, on the migrated content
(content `references-refactor`, or `content/yp-94-chapter-26` once it's merged there).

Unless a check says otherwise, it uses any file with references. File names are under
`content/` in the content repo.

## Tokens in the text

1. Backspace right after a reference removes the whole reference. Delete right before
   one does the same.
2. The caret steps over a reference with the arrow keys and never lands inside it.
3. A mouse selection that starts or ends inside a reference extends to take the whole
   reference.
4. Undo after deleting a reference brings it back with its template and targets. Redo
   deletes it again.
5. Copy a passage with references and paste it in the same file and in another file's
   panel. The pasted references render in the target panel. Save both files, and
   `check-refs` reports no problems.
6. Copy a reference into another file and edit the copy. The original is unchanged.
7. Terms are inserted and edited in the term popup. See [Terms](#terms).
8. Delete a block holding references, and a list item holding one. Save, and the list
   has no leftover items.

## How references show

9. Open a chapter and a section. Each reference shows as the site renders it, with
   brackets around the linked part and no underline. Hovering a link shows its target
   quickly.
10. Capitalization: a reference at the start of a field or after `.`, `?` or `!` is
    capitalized. One at the start of `**...**` is capitalized only if the bold run
    itself starts a sentence. Type before a reference to move it into and out of a
    sentence start, and the capital follows.
11. Error states show the reference in red with a wavy underline and the reason on
    hover:
    - edit the templates file on disk to break or remove a template the open file uses;
    - paste a reference into a formula's content;
    - type a `$` right before a reference and another right after it, so the reference
      is inside a math span. The site reads no references in math.
12. Fix the templates file on disk. The references recover without reopening the panel,
    and the pop-up for the problem appeared while it was broken.
13. Break `labels.json` in services. Every reference shows the registry error.
    Restore it afterwards.
14. Reorder embeds so the numbering changes and save. References in other open panels
    show the new numbers.
15. A long reference with several targets wraps sensibly at the end of a line.
16. Light, dark and high-contrast themes: the reference colour, the error colour on
    purple and the popup all read well.
17. The sidebar tree has no reference items under entities, sections or chapters.

## Creating a reference

18. In `08-a-miller-rabin-tanuk-szama.yaml` (section 24.8), type `[` after "Ha $n$ ",
    then `prím`, then Enter. `[prím]` appears. Save: the list gains
    `{ text: prím, target: definitions.primtulajdonsagu-elem.terms.prime }` at the right
    index, and the later references are renumbered.
19. Undo once removes the new reference. Redo restores it.
20. Type `[prím` fast. Every letter lands in the search box, none in the text. Repeat on
    a Hungarian keyboard, where `[` takes Option or AltGr.
21. `[` inside `$...$`, inside `^...^` and after an unclosed `$` types a plain `[`.
22. `[[` in a definition gives `[[]]` and the term flow as before. In a section file the
    second `[` does nothing.
23. In a figure lead-in, `[` then `*` inserts `[*]`. It shows as the figure's
    self-reference and behaves as one unit, like other references.
24. Create a theorem reference: search `23.10`, pick it, choose `a [23.10. Tétel]ben`,
    check the preview at the caret, and confirm. Move down the template list with the
    arrow keys past its bottom edge: the list scrolls to keep the selected row in view.
25. Tab on a term hit opens Text mode with that text, ready to edit.
26. Select a word and type `[`. The word is the search and the link text, and
    confirming replaces it. With a selection across lines or one holding a reference,
    `[` opens at the caret and replaces nothing.
27. Enter a URL, `https://hu.wikipedia.org/wiki/Prímszám`, with the text `Wikipedia`.
28. Pick a target in the sidebar while the popup is open. Start another pick and cancel
    it with Escape: both the pick and the popup close.
29. Search the popup for a claim inside a subsection or a details block. It isn't
    offered, since the site doesn't number such claims, and the sidebar doesn't list
    it either.
30. The popup opens in every text field that reads references, including the figure
    caption and the quote, and in none of formula content, claim formula or typewriter
    rows.

## Editing a reference

31. Click a reference. The popup opens below it and the reference is highlighted.
    Change the template: the reference updates live. Escape restores it.
32. F2 with the caret next to a reference, and Enter on a selected reference, open the
    popup. Check that VS Code doesn't take F2 first. If it does, F2 needs to become
    Ctrl+Enter.
33. Clicking a reference in another field while a popup is open closes the first popup
    without changes and opens the second.
34. In chapter 24, edit the four-chapter list `a [18.], [20.], [22.] és [23. fejezet]ekben`:
    add chapter 21, remove chapter 20, then check the preview and the saved `targets`.
35. Add chapter 24 to a single `a [23. fejezet]`. The popup keeps `the-index-chapter`,
    says it takes exactly 1 target, and blocks Apply until a list template is chosen.
36. Build a mixed list of 23.9. Definíció, 23.10. Tétel and 24.16. Tétel with
    `each-the-index-label`. The target list shows the two groups.
37. Switch an item to Text, edit it and confirm. On an item with two targets, the switch
    is disabled with the reason.
38. Open (↗) on a target opens its panel, or the browser for a URL. Open the current
    panel with a single click in the sidebar first: it stays open next to the target's
    panel.
39. A reference whose target was renamed shows "not found" and Re-pick.
40. A damaged reference, typed as `[@zz]`, shows the reason and offers only Remove.
41. Edit the templates file on disk while a popup is open. The target list and the
    previews refresh.
42. With a broken label registry, the popup shows the registry message.

## Popup placement

43. A reference on the last visible line: the popup opens above it. In a narrow pane
    the popup scrolls inside. A reference wrapped over two lines: the popup covers
    neither line.
44. Scroll with the popup open: it follows the reference. Scroll the reference out of
    view: the popup closes.

## Saving

45. Open several files, including long chapters, and save each without editing it.
    `git status` in the content repo shows no change.

## Claim nouns

These need the content after the claim noun migration (`claim-label` on the entities
of `scripts/migrate-claim-labels.yaml`, and the claim templates that read
`target.label`).

46. Open `definitions.gyuru-test`. A second dropdown under the label one shows
    `gyűrűaxióma (ring-axiom)`. Choose `állítás (statement), default` and save:
    `claim-label` is gone from the file. Choose `gyűrűaxióma (ring-axiom)` again and
    save: `claim-label: ring-axiom` is back after `title` (after `label` when the file
    has one), and `git diff` shows no change to the file.
47. Open a theorem with no claim block. It has no claim noun dropdown. Add a claim
    block: the dropdown appears.
48. With a panel that cites one of `gyuru-test`'s claims open beside it, change the noun
    and save. The reference shows the new noun without reopening the panel. Open the
    reference's popup: the previews of the templates that read `target.label` show it
    too.
49. Put `claim-label: no-such-noun` in a definition's file and reload the content. The
    dropdown shows `no-such-noun (unknown)`, marked invalid, with a hint that the site
    build rejects it.

## Rulesets

These need the content with `content/rulesets/definite-articles.hu.yaml`.

50. Open a panel with references whose templates call `the()`, such as `az [1.2. Tétel]`,
    and open a reference's popup. Change `definite-articles.hu.yaml` on disk, for
    example by moving the `az` number rule below the `a` one. The articles in the
    panel and in the popup's previews change without reopening either, and change
    back when the file is restored.
51. Break `definite-articles.hu.yaml`, with invalid YAML or a regex that doesn't
    compile. A pop-up names the file and the rule, and every reference whose template
    calls `the()` shows the missing-ruleset error. Remove a rule a reference needs: the
    pop-up doesn't appear, and that reference shows that no rule matches its string.

## Terms

These need the content after the term forms migration (step 4a of
`docs/plans/centralize-term-forms/plan.md`), whose terms have `default` and
`variants`.

52. Open a definition with a term. The term shows in gold as its `display`, each
    bold-italic part in brackets, such as `[univerzális álprím]nek vagy
    [Carmichael-szám]nak`. The panel has no bottom pane and no terms table.
53. In a definition, type `[` and then `[` in the empty search box. The term popup
    opens and the text is unchanged. Escape: the text is still unchanged and nothing
    is in the undo history. Type `[[` again, fill in a key and a word, and press Enter:
    the term is inserted at the caret. Save, and the file's `terms` map has it, in the
    order the text inserts its terms.
54. In a chapter and in a section, `[[` leaves the reference popup open with an empty
    search box and opens no term popup. Inside `$...$`, `[` types a plain `[`.
55. The caret steps over a term with the arrow keys, and a mouse selection that starts
    or ends inside one takes it whole. Backspace after a term removes it, and a save
    then removes it from the `terms` map. Delete a block that holds a term: the same.
56. Undo after deleting a term brings it back with its slug, display and every variant
    with its cases; save, and `git diff` shows no change to the file. Redo deletes it
    again.
57. Click a term, press F2 with the caret next to one, and press Enter with one
    selected: each opens the term popup, highlighted on its token and never covering
    it. Select the term in the sidebar: the panel goes to its token and opens the
    popup. A term with many variants scrolls inside the popup; near the bottom of the
    pane the popup opens above the term.
58. In the popup, add a variant, rename it, mark it as listed in the glossary, add a
    case to it, and Apply. Save: the variant is under the key made from its word, with
    `synonym: true` and the case. Rename the word again and save: the key follows.
    Remove the variant and save: it is gone. Undo in the text after each Apply brings
    back the term as it was before it.
59. Open a term that other files reference. The popup shows how many references in
    the loaded content name the term and how many come from other files, and each
    variant shows how many name it. Delete term is disabled, and so is the remove
    button of a variant that references use. A term referenced only from its own file
    can be deleted.
60. Copy a term and paste it in the same file: the copy is plain words. Cut it and
    paste it elsewhere in the same file: it stays a term. Paste it into another
    definition's panel: it is a term there, and both files save with the term in each
    `terms` map. Paste it into a chapter: it is plain words.
61. Define a term in a proof with the popup and save. Reload the content: the term is
    still there, shows in the sidebar under the proof, and the reference popup of
    another panel offers it as a target.
