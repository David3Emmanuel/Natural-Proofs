# Natural Proofs

An editor for formalizing an argument in predicate logic, checking whether the conclusion
follows, and finding out what the argument is taking for granted.

You write each sentence in your own words, choosing who or what it is about — a name, a kind of
thing (_every man_, _some republic_, _no monarchy_), or _everything_ / _something_ / _nothing_ — and
what you say about it. What you say can be one word, a relation with another noun phrase (_knows a
rich person_), or several ways of being joined by _and_ or _or_. The app turns the sentence into a
formula, checks the argument, and shows a counterexample when the conclusion doesn't follow.

Nobody has to type a symbol. The formulas are shown under each sentence so you can see what your
wording amounts to, and every visible formula has a plain-English reading beside it.

![Natural Proofs checking that Socrates is mortal follows from two premises](docs/screenshot.png)

## Running it

```
pnpm install
pnpm dev      # http://localhost:5173
pnpm test     # run the tests
pnpm build    # type-check and production bundle
```

There is no backend and no network use at runtime. The argument is saved to `localStorage` as you
type; _Save_ and _Open_ in the toolbar move it as a JSON file, and _markdown_ writes a copy of the
formalized argument.

## A worked example

1. Press **New** to start an empty argument (confirm if prompted).
2. **Add a premise** → **A sentence**. Choose _every_ as the subject and _man_ as the kind; if _man_
   isn't there yet, press **+ new word** and type it: _man_ reads _is a man_; _beard_ reads _has a
   beard_. For the predicate choose _mortal_. The line above reads _Every man is mortal_.
3. Pick how to say it — _Every man is mortal_ or _All men are mortal_, each written in the words you
   just chose — then press **Add the sentence**.
4. **Add a premise** again → **A sentence** → _a name_ → **+ new name** for _Socrates_, with the
   word _man_: _Socrates is a man_.
5. **Add a conclusion** and build _Socrates is mortal_ the same way.
6. The rail says **It must be true**. Remove _Every man is mortal_ and it says **It cannot be
   determined**, shows one situation where the conclusion holds and one where it fails, and
   suggests _Every man is mortal_. Press **Add as a premise** and it is settled again.

Definitions, premises and conclusions are separate lists. A definition fixes what a word means
rather than asserting something about the world, and the checker uses it alongside the premises.
Premises and conclusions move between each other with **move to …**; a definition stays in its
own list.

Every example in the _Examples…_ menu is a starting point; the one called _Socrates, one premise
short_ is the walkthrough above with the middle step skipped.

## Several conclusions

Each conclusion is checked against every premise, independently. Add as many as you like; each row
carries its own answer, the rail switches between them with the chips above the verdict, and the
toolbar chip summarizes the document (`all settled`, `2 of 4 settled`). Contradictory premises are
reported once, not once per conclusion.

## Compound sentences

_If Socrates is a man, then Socrates is mortal_ is one sentence, one row, one formula. Start **Two
sentences joined**, pick the connective, then write each of the two parts inside it — each part gets
the same sentence builder, and a part can itself be a compound. The parts are held inside the
sentence: they never appear in the argument, and they are never premises unless you also assert
them separately.

The predicate can be compound too. In _Socrates is both mortal and Greek_, the second part is two
ways of being joined by _and_ or _or_: choose the first word, press **and…**, and add the rest; each
clause can be denied with _not_. This is one claim, not two, and the difference matters for
existentials — _some man is both_ is not the same as two separate _some man is_ claims.

Bare quantifiers need no kind: _everything_, _something_, _nothing_ — `Everything is mortal`,
`Nothing is depressed`, `Something is not mortal`.

## Relations

A two-place word — _knows_, _loves_, _pays more tax than_ — takes another thing in its object
slot. That thing can be a name (_Socrates knows Plato_), a noun phrase (_David knows a rich
person_, _every republic knows a monarchy_), or **itself**, which points back at the subject:
_nothing pays more tax than itself_, _all men pay more tax than themselves_. A restriction can use
it too — _everyone who pays more tax than themselves is unhappy_ — because the restriction's
subject is a bound thing as well. The formula says what it looks like: `∀x.¬pays-more-tax-than(x,
x)`, and the checker reasons with it like any other relation.

## Wording

A word carries the way it reads. Open **Words** to change it:

| Field           | Meaning                       | Example                                |
| --------------- | ----------------------------- | -------------------------------------- |
| about one       | used after a singular subject | `is a man`, `has a beard`, `is mortal` |
| about several   | used after a plural subject   | `are men`, `have beards`               |
| every ___       | the noun form                 | `man`                                  |
| all ___         | the plural noun form          | `men`                                  |
| between the two | for a two-place word          | `loves`                                |
| other way round | its passive, if you want it   | `is loved by`                          |

The builder asks for the words first and the wording second, so every option in that list is
written in the sentence you are actually building. Changing a phrasing changes every sentence the
app writes with it. It never changes a formula's meaning, but it does change how the formula is
written: the formula is displayed in your words, not in the internal names the app gave them, so
renaming a word updates the formula line too. Click anywhere outside a panel or a menu to close it.

A finished sentence can be reopened with **edit** and restructured; **Update the sentence** replaces
it in place. The sentence is also yours to retype directly on the claim: the formula stays as it is,
and the reading under it shows what the formula says in the current words.

A **definition** says what a word means: _A thing is a nepo baby exactly when it knows a rich
person_, _A thing is depressed exactly when it is sad and does not have interest_. The Definitions
section builds only that form — the defined word, then the criterion — so it never needs to say “by
definition”: the heading already does. The criterion can be a word, a relation with a noun phrase,
or a compound, which is how a defined term can carry a relational meaning. Explanations such as
_because_ are not offered: they are not truth-functional, so the app would rather you state the
implication yourself than pretend to read a cause.

## Checking

Two engines answer the question, and neither is allowed to guess:

- **Counterexample search** tries every finite situation up to four things. A situation it finds
  is real: it satisfies the premises and falsifies the conclusion, and the app re-checks it before
  showing it.
- **Refutation** converts the premises and the denied conclusion to clause form and searches for a
  contradiction. A closed refutation is proof that no counterexample exists, of any size.

Each conclusion gets one of three answers, and the third is a real answer rather than a gap:

- **Must be true** — the premises entail it.
- **Must be false** — the premises entail its negation. The app checks this for you; you never write
  the negation into the argument, and there is no situation to show because none exists.
- **Cannot be determined** — both are possible; one situation for each is shown.

A verdict of **must be true** or **must be false** only ever comes from a closed refutation.
**Cannot be determined** only ever comes from finding both kinds of situation. If the checker runs
out of budget on either side, the answer is **couldn't settle** with the bound named — never a
guess. If the premises contradict each other, the app says so rather than answering anything.

Hidden assumptions come from the same counterexamples. The app builds candidate premises out of the
words already in the argument, drops the ones that would change nothing, and keeps only the
candidates that close the argument when added. Each suggestion is therefore checked, not merely
plausible. A candidate that only mentions the named individuals is offered after a general
statement, not before it. When the conclusion is about a defined term, the definition's criteria are
candidates too — _a person is depressed exactly when they are sad and lose interest_ turns "David is
depressed" into "David is sad and does not have interest". A criterion the premises already give is
left out, so the suggestion is the remainder, not a conjunction repeating a premise.

## Keyboard

| Key                    | Action                                              |
| ---------------------- | --------------------------------------------------- |
| `Ctrl`/`Cmd` + `Enter` | Check the argument                                  |
| `Esc`                  | Close a panel                                       |
| `Tab`                  | Move between the sentence, its actions and the rail |

## Layout

```
src/logic/      formulas, parsing, models, counterexample search, refutation, abduction, sentence trees
src/surface/    word forms, realization, wording choices
src/state/      the argument document, reducer, persistence, examples, the old-sentence converter
src/ui/         claim list, sentence builder, vocabulary panel, verdict and counterexample views
src/test/       engine, wording, state and UI tests
scripts/shot.mjs    headless screenshots for visual checks
```

## Limits

- The English sentence and the formula are paired by you. Nothing here reads English.
- Function symbols are not accepted in the symbol field; use a word for the property instead.
- The same English can be formalized at different depths — _has a beard_ as one property, or as a
  beard that is owned. That choice is yours.
- Tense, mass nouns and number beyond singular and plural are outside what the wording helpers
  manage. The phrasing fields accept whatever you type.
- The counterexample search is a bounded search. A valid argument without a short proof may be
  reported as undetermined; it is never reported as invalid without a situation to show.
- The hidden-assumption search finds premises that would make a conclusion follow. It does not
  report what a statement takes for granted in the verbal-reasoning sense; a repair that closes the
  argument only by leaving a kind empty is shown apart, with that reason, rather than offered.
- Quantifiers are noun phrases: the subject, then any object noun phrases left to right. A
  conditional or biconditional is a sentence form, not a predicate form, so _every man is such that
  if … then …_ is not offered.
- Custom wordings are not part of this version; the built-in wordings cover the sentence forms the
  builder makes. The wording list on a claim offers the forms that can say that sentence.
- Old documents are converted to the sentence tree when they load; a sentence that cannot be
  converted keeps its text and formula and becomes a raw claim, which can still be checked and
  edited as a formula.
