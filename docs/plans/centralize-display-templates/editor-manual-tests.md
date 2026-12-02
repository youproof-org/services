# Editor manual tests

Checks for editor 2.0.0 that the editor's UI tests (`test/ui/` in the editor repo)
can't make. Those tests drive the real webview in a browser against a stand-in for
VS Code, so the checks left here need a real VS Code window, a real keyboard layout
or a person's eye, or they look at a known issue the tests work around. Each says why
it stays manual. Run them before the release, in an editor built from the
`references-refactor` branches of editor and services, on the migrated content
(content `references-refactor`, or `content/yp-94-chapter-26` once it's merged there).

Unless a check says otherwise, it uses any file with references. File names are under
`content/` in the content repo.

## Tokens in the text

1. Press the mouse on a reference and drag away from it. Known behaviour: the press
   opens the reference's popup and nothing is selected, so a selection can't start
   inside a reference. Check whether that reads as intended. A drag that ends inside a
   reference is covered by the tests. This stays manual because the tests don't treat
   the current behaviour as the wanted one.

## How references show

2. A long reference with several targets wraps sensibly at the end of a line. This
   stays manual because "sensibly" is a judgment the tests can't make; they check only
   that the popup covers neither line.
3. Light, dark and high-contrast themes: the reference colour, the error colour on
   purple, the gold of a term and both popups all read well. This stays manual because
   the tests run in one fixed set of theme colours, not VS Code's themes.

## Creating a reference

4. On a Hungarian keyboard, where `[` takes Option or AltGr, type `[prím` fast. Every
   letter lands in the search box, none in the text. This stays manual because the
   tests send the `[` key itself, not the key combination a keyboard layout composes
   it from.
5. In a definition, click in a top-level claim's Content field and type `[` straight
   away. Expected: the reference popup keeps focus, so Enter and the arrow keys work
   in it. Known issue: the field takes focus back, because the claim's refocus effect
   in `media/src/editor/blocks/ClaimBlock.tsx` runs when the host's selection of the
   claim comes back. A claim inside a subsection is fine. This stays manual because
   the UI tests wait 300 ms after clicking a claim to step around it.

## Editing a reference

6. Press F2 with the caret next to a reference, and next to a term. The panel's popup
   opens, and VS Code doesn't take F2 first. If it does, F2 needs to become
   Ctrl+Enter. This stays manual because the tests send keys straight to the page,
   with none of VS Code's keybindings in the way.

## Saving

7. In a definition, make some unsaved edits, then delete a term that another file
   references in a way the panel's counts missed, and save. The save is refused and
   the file is unchanged; the tests cover that. Known issue: the whole panel is
   replaced by the message (the generic `setError` path in
   `media/src/editor/NodeView.tsx`), so the author loses sight of the unsaved edits.
   Check what the author sees, and whether the edits can be recovered. The same path
   shows for any refused save, such as a new claim block saved without a name. This
   stays manual because the tests check the refusal, not how it looks.

## Claim nouns

These need the content after the claim noun migration (`claim-label` on the entities
of `scripts/migrate-claim-labels.yaml`, and the claim templates that read
`target.label`).

8. Open `definitions.gyuru-test`. Choose `állítás (statement), default` and save, then
   choose `gyűrűaxióma (ring-axiom)` again and save. Expected: `git diff` shows no
   change to the file. Known issue: a save that changes the data writes every term
   case in block style, so the file's `ins: { base: összeadás, suffix: sal }` lines
   come back as three lines each. About a hundred content files write their cases
   that way. This stays manual until the writer keeps the style; the tests check that
   the data comes back as it was.

## Rulesets

These need the content with `content/rulesets/definite-articles.hu.yaml`.

9. Open a panel with references whose templates call `the()`, such as `az [1.2. Tétel]`,
   and open a reference's popup. Change `definite-articles.hu.yaml` on disk, for
   example by moving the `az` number rule below the `a` one. The articles in the
   panel and in the popup's previews change without reopening either, and change
   back when the file is restored. This stays manual because the UI tests stand in
   for VS Code's file watcher on the rulesets folder.

## Terms

These need the content after the term forms migration, whose terms have `default`,
`variants` and variant `cases`.

10. Scroll a definition's panel so its term is out of view, then select the term in
    the sidebar. The panel scrolls to the token and opens the term popup there. This
    stays manual because the UI test of the scroll was unreliable next to the rest of
    the suite.
