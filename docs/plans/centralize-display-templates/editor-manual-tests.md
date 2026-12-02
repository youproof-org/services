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
    purple, the gold of a term and both popups all read well.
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
22. In a figure lead-in, `[` then `*` inserts `[*]`. It shows as the figure's
    self-reference and behaves as one unit, like other references.
23. Create a theorem reference: search `23.10`, pick it, choose `a [23.10. Tétel]ben`,
    check the preview at the caret, and confirm. Move down the template list with the
    arrow keys past its bottom edge: the list scrolls to keep the selected row in view.
24. Select a word and type `[`. The word is the search and the link text, and
    confirming replaces it. With a selection across lines or one holding a reference,
    `[` opens at the caret and replaces nothing.
25. Enter a URL, `https://hu.wikipedia.org/wiki/Prímszám`, with the text `Wikipedia`.
26. Pick a target in the sidebar while the popup is open. Start another pick and cancel
    it with Escape: both the pick and the popup close.
27. Search the popup for a claim inside a subsection or a details block. It isn't
    offered, since the site doesn't number such claims, and the sidebar doesn't list
    it either.
28. The popup opens in every text field that reads references, including the figure
    caption and the quote, and in none of formula content, claim formula or typewriter
    rows.

## Editing a reference

29. Click a reference. The popup opens below it and the reference is highlighted.
    Change the template: the reference updates live. Escape restores it.
30. F2 with the caret next to a reference, and Enter on a selected reference, open the
    popup. Check that VS Code doesn't take F2 first. If it does, F2 needs to become
    Ctrl+Enter.
31. Clicking a reference in another field while a popup is open closes the first popup
    without changes and opens the second.
32. In chapter 24, edit the four-chapter list `a [18.], [20.], [22.] és [23. fejezet]ekben`:
    add chapter 21, remove chapter 20, then check the preview and the saved `targets`.
33. Add chapter 24 to a single `a [23. fejezet]`. The popup keeps `the-index-chapter`,
    says it takes exactly 1 target, and blocks Apply until a list template is chosen.
34. Build a mixed list of 23.9. Definíció, 23.10. Tétel and 24.16. Tétel with
    `each-the-index-label`. The target list shows the two groups.
35. Switch an item to Text, edit it and confirm. On an item with two targets, the switch
    is disabled with the reason.
36. Open (↗) on a target opens its panel, or the browser for a URL. Open the current
    panel with a single click in the sidebar first: it stays open next to the target's
    panel.
37. A reference whose target was renamed shows "not found" and Re-pick.
38. A damaged reference, typed as `[@zz]`, shows the reason and offers only Remove.
39. Edit the templates file on disk while a popup is open. The target list and the
    previews refresh.
40. With a broken label registry, the popup shows the registry message.

## Popup placement

41. A reference on the last visible line: the popup opens above it. In a narrow pane
    the popup scrolls inside. A reference wrapped over two lines: the popup covers
    neither line.
42. Scroll with the popup open: it follows the reference. Scroll the reference out of
    view: the popup closes.

## Saving

43. Open several files, including long chapters, and save each without editing it.
    `git status` in the content repo shows no change.

## Claim nouns

These need the content after the claim noun migration (`claim-label` on the entities
of `scripts/migrate-claim-labels.yaml`, and the claim templates that read
`target.label`).

44. Open `definitions.gyuru-test`. A second dropdown under the label one shows
    `gyűrűaxióma (ring-axiom)`. Choose `állítás (statement), default` and save:
    `claim-label` is gone from the file. Choose `gyűrűaxióma (ring-axiom)` again and
    save: `claim-label: ring-axiom` is back after `title` (after `label` when the file
    has one), and `git diff` shows no change to the file.
45. Open a theorem with no claim block. It has no claim noun dropdown. Add a claim
    block: the dropdown appears.
46. With a panel that cites one of `gyuru-test`'s claims open beside it, change the noun
    and save. The reference shows the new noun without reopening the panel. Open the
    reference's popup: the previews of the templates that read `target.label` show it
    too.
47. Put `claim-label: no-such-noun` in a definition's file and reload the content. The
    dropdown shows `no-such-noun (unknown)`, marked invalid, with a hint that the site
    build rejects it.

## Rulesets

These need the content with `content/rulesets/definite-articles.hu.yaml`.

48. Open a panel with references whose templates call `the()`, such as `az [1.2. Tétel]`,
    and open a reference's popup. Change `definite-articles.hu.yaml` on disk, for
    example by moving the `az` number rule below the `a` one. The articles in the
    panel and in the popup's previews change without reopening either, and change
    back when the file is restored. This stays manual because the UI tests stand in
    for VS Code's file watcher on the rulesets folder.

## Terms

These need the content after the term forms migration, whose terms have `default`,
`variants` and variant `cases`.

49. Scroll a definition's panel so its term is out of view, then select the term in
    the sidebar. The panel scrolls to the token and opens the term popup there. This
    stays manual because the UI test of the scroll was unreliable next to the rest of
    the suite.
