# Natural Proofs

An editor for formalizing an argument in predicate logic, checking whether the conclusion
follows, and finding out what the argument is taking for granted.

You write each sentence in your own words and pick a shape for it — *every … is …*, *at least one
… is …*, *none … are …*, *if … then …*. The app turns the shape and your words into a formula,
checks the argument, and shows a counterexample when the conclusion doesn't follow.

Nobody has to type a symbol. The formulas are shown under each sentence so you can see what your
wording amounts to, and every visible formula has a plain-English reading beside it.

## Running it

```
pnpm install
pnpm dev      # http://localhost:5173
pnpm test     # 69 tests
pnpm build    # type-check and production bundle
```

There is no backend and no network use at runtime. The argument is saved to `localStorage` as you
type; *Save* and *Open* in the toolbar move it as a JSON file, and *markdown* writes a copy of the
formalized argument.

## A worked example

1. Press **Add a sentence**, choose *About a kind of thing*, then *All of one kind are the other
   kind*.
2. Choose a word for each blank. If the word isn't there yet, press **+ new word** and type it:
   *man* reads *is a man*; *beard* reads *has a beard*.
3. Now choose how to say it — *Every man is mortal*, *All men are mortal*, and so on, each written
   in the words you just chose — then press **Add the sentence**.
4. Add *Socrates is a man* the same way from *About one thing*, with **+ new name** for *Socrates*.
5. Mark *Socrates is mortal* as the conclusion.
6. The rail says **It does not follow**, shows a situation where the premises hold and the
   conclusion fails, and suggests *Every man is mortal*. Press **Add as a premise** and it says
   **It follows.**

Every example in the *Examples…* menu is a starting point; the one called *Socrates, one premise
short* is the walkthrough above with the middle step skipped.

## Compound sentences

*If Socrates is a man, then Socrates is mortal* is one sentence, one row, one formula. Choose **Two
sentences joined**, pick the connective, then write each of the two parts inside it — each part gets
the same shape-and-words treatment, and a part can itself be a compound. The parts are held inside
the sentence: they never appear in the argument, and they are never premises unless you also assert
them separately.

## Wording

A word carries the way it reads. Open **Words** to change it:

| Field | Meaning | Example |
| --- | --- | --- |
| about one | used after a singular subject | `is a man`, `has a beard`, `is mortal` |
| about several | used after a plural subject | `are men`, `have beards` |
| every ___ | the noun form | `man` |
| all ___ | the plural noun form | `men` |
| between the two | for a two-place word | `loves` |
| other way round | its passive, if you want it | `is loved by` |

The composer asks for the words first and the wording second, so every option in that list is
written in the sentence you are actually building. Changing a phrasing changes every sentence the
app writes with it. It never changes a formula's meaning, but it does change how the formula is
written: the formula is displayed in your words, not in the internal names the app gave them, so
renaming a word updates the formula line too. Click anywhere outside a panel or a menu to close it.

The sentence patterns live under **Words → Sentence patterns**. Built-in patterns cover the usual
frames and are fixed; add your own for a frame none of them covers, using blanks such as
`{A.noun}` and `{B.one}`. A custom pattern can put the parts in a different order — `Only {B.nouns}
{A.many}` says the same thing as `Every {A.noun} {B.one}` — but it cannot change what the sentence
means, because the shape fixes that.

When a built-in wording has two readings (*Men are not mortal*, *A dog is loyal*), the app asks
which one you meant instead of guessing. A custom wording is yours to check: the claim shows the
formula and its reading side by side.

The English sentence on a claim is yours to edit freely. The formula stays as it is, and the
reading under it shows what the formula says in the current words.

## Checking

Two engines answer the question, and neither is allowed to guess:

- **Counterexample search** tries every finite situation up to four things. A situation it finds
  is real: it satisfies the premises and falsifies the conclusion, and the app re-checks it before
  showing it.
- **Refutation** converts the premises and the denied conclusion to clause form and searches for a
  contradiction. A closed refutation is proof that no counterexample exists, of any size.

A verdict of **follows** only ever comes from a closed refutation. **Does not follow** only ever
comes from a counterexample. Everything else is reported as **undetermined**, with the bound that
stopped it named. If the premises contradict each other, the app says so rather than claiming the
conclusion follows from nothing.

Hidden assumptions come from the same counterexamples. The app builds candidate premises out of the
words already in the argument, drops the ones that would change nothing or that contradict the
premises, and keeps only the candidates that close the argument when added. Each suggestion is
therefore checked, not merely plausible. A candidate that only mentions the named individuals is
offered after a general statement, not before it.

## Keyboard

| Key | Action |
| --- | --- |
| `Ctrl`/`Cmd` + `Enter` | Check the argument |
| `Esc` | Close a panel |
| `Tab` | Move between the sentence, its actions and the rail |

## Layout

```
src/logic/      formulas, parsing, models, counterexample search, refutation, abduction
src/surface/    word forms, sentence patterns, realization, pattern matching
src/state/      the argument document, reducer, persistence, examples
src/ui/         claim list, composer, vocabulary panel, verdict and counterexample views
src/test/       engine, wording, state and UI tests
scripts/shot.mjs    headless screenshots for visual checks
```

## Limits

- The English sentence and the formula are paired by you. Nothing here reads English.
- Function symbols are not accepted in the symbol field; use a word for the property instead.
- The same English can be formalized at different depths — *has a beard* as one property, or as a
  beard that is owned. That choice is yours.
- Tense, mass nouns and number beyond singular and plural are outside what the wording helpers
  manage. The phrasing fields accept whatever you type.
- The counterexample search is a bounded search. A valid argument without a short proof may be
  reported as undetermined; it is never reported as invalid without a situation to show.
