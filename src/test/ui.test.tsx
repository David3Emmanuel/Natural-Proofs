import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { AssumptionCards } from '../ui/AssumptionCards';
import { parseFormula } from '../logic/parser';

beforeEach(() => {
  localStorage.clear();
});

function claimTexts(): string[] {
  return screen
    .getAllByRole('textbox')
    .filter((element) => element.classList.contains('claim__text'))
    .map((element) => (element as HTMLTextAreaElement).value);
}

function region(name: 'Definitions' | 'Premises' | 'Conclusions') {
  return within(screen.getByRole('region', { name }));
}

async function openComposer(
  user: ReturnType<typeof userEvent.setup>,
  target: 'definition' | 'premise' | 'conclusion',
) {
  const name =
    target === 'premise' ? 'Add a premise' : target === 'conclusion' ? 'Add a conclusion' : 'Add a definition';
  await user.click(screen.getByRole('button', { name }));
  return screen.findByRole('dialog', { name: 'Add a sentence' });
}

/** Builds "Socrates is a man" style sentences through the click-only flow. */
async function addParticular(
  user: ReturnType<typeof userEvent.setup>,
  target: 'premise' | 'conclusion',
  sentence: string,
  thing: string,
  word: string,
): Promise<void> {
  const dialog = await openComposer(user, target);
  await user.click(within(dialog).getByRole('button', { name: /^A sentence/ }));
  await user.selectOptions(within(dialog).getByLabelText('Who or what?'), 'name');
  await user.selectOptions(within(dialog).getByLabelText('Choose a name'), thing);
  await user.selectOptions(within(dialog).getByLabelText('Choose a word'), word);
  if (sentence.includes('not')) {
    await user.click(within(dialog).getByRole('button', { name: 'not' }));
  }
  await user.click(within(dialog).getByRole('button', { name: sentence }));
  await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));
}

describe('the argument editor', () => {
  it('opens on an argument whose conclusion must be true', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'It must be true.' })).toBeTruthy();
    expect(claimTexts()).toEqual(['Every man is mortal.', 'Socrates is a man.', 'Socrates is mortal.']);
    expect(region('Premises').getAllByRole('textbox')).toHaveLength(2);
    expect(region('Conclusions').getAllByRole('textbox')).toHaveLength(1);
  });

  it('switches to an argument with a premise missing and shows both situations', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText('Open an example'), 'socrates-gap');
    await user.click(await screen.findByRole('button', { name: 'Replace' }));

    expect(await screen.findByRole('heading', { name: 'It cannot be determined.' })).toBeTruthy();
    expect(screen.getByText('A situation where it fails')).toBeTruthy();
    expect(screen.getByText('A situation where it holds')).toBeTruthy();
    expect(screen.getByText('What the argument is taking for granted')).toBeTruthy();
  });

  it('repairs the argument when the suggested premise is added', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText('Open an example'), 'socrates-gap');
    await user.click(await screen.findByRole('button', { name: 'Replace' }));
    await screen.findByRole('heading', { name: 'It cannot be determined.' });

    const [first] = screen.getAllByRole('button', { name: 'Add as a premise' });
    await user.click(first);

    expect(await screen.findByRole('heading', { name: 'It must be true.' })).toBeTruthy();
    expect(claimTexts()).toHaveLength(3);
  });

  it('answers must be false without anyone writing a negation', async () => {
    const user = userEvent.setup();
    render(<App />);
    await addParticular(user, 'conclusion', 'Socrates is not mortal.', 'socrates', 'Mortal');

    const conclusions = await screen.findByRole('region', { name: 'Conclusions' });
    expect(await within(conclusions).findByText('must be false')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'It must be false.' })).toBeTruthy();
  });

  it('checks several conclusions in parallel and switches between them', async () => {
    const user = userEvent.setup();
    render(<App />);
    await addParticular(user, 'conclusion', 'Socrates is not mortal.', 'socrates', 'Mortal');

    expect(await screen.findByRole('heading', { name: 'It must be false.' })).toBeTruthy();
    expect(screen.getByText('all settled')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /^C1/ }));
    expect(await screen.findByRole('heading', { name: 'It must be true.' })).toBeTruthy();
  });

  it('moves a premise into the conclusions', async () => {
    const user = userEvent.setup();
    render(<App />);
    const [moveFirst] = region('Premises').getAllByRole('button', { name: 'move to conclusions' });
    await user.click(moveFirst);

    expect(region('Premises').getAllByRole('textbox')).toHaveLength(1);
    expect(region('Conclusions').getAllByRole('textbox')).toHaveLength(2);
  });

  it('starts a new, empty argument after asking', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'New' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start a new argument?' });
    await user.click(within(dialog).getByRole('button', { name: 'Start new' }));

    expect(claimTexts()).toHaveLength(0);
    expect(screen.getByText('not checked')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Not ready yet' })).toBeTruthy();
  });

  it('leaves the argument alone when the new-argument prompt is cancelled', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'New' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start a new argument?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep this one' }));

    expect(claimTexts()).toHaveLength(3);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('builds a premise from words without any symbols', async () => {
    const user = userEvent.setup();
    render(<App />);
    const dialog = await openComposer(user, 'premise');

    await user.click(within(dialog).getByRole('button', { name: /^A sentence/ }));
    await user.selectOptions(within(dialog).getByLabelText('Who or what?'), 'name');
    await user.selectOptions(within(dialog).getByLabelText('Choose a name'), 'socrates');
    await user.selectOptions(within(dialog).getByLabelText('Choose a word'), 'Man');

    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'Socrates is a man.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));

    expect(screen.queryByRole('dialog', { name: 'Add a sentence' })).toBeNull();
    expect(region('Premises').getAllByRole('textbox')).toHaveLength(3);
    expect(claimTexts()).toContain('Socrates is a man.');
  });

  it('builds a definition into its own section', async () => {
    const user = userEvent.setup();
    render(<App />);
    const dialog = await openComposer(user, 'definition');

    expect(within(dialog).queryByRole('button', { name: /Write the formula myself/ })).toBeNull();
    await user.selectOptions(within(dialog).getByLabelText('The word being defined'), 'Man');
    await user.selectOptions(within(dialog).getByLabelText('Choose a word'), 'Mortal');
    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'A thing is a man exactly when it is mortal.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));

    expect(region('Definitions').getAllByRole('textbox')).toHaveLength(1);
    expect(region('Definitions').getByDisplayValue('A thing is a man exactly when it is mortal.')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Definitions' })).queryByRole('button', { name: /move to/ })).toBeNull();
  });

  it('builds a compound predicate in one sentence', async () => {
    const user = userEvent.setup();
    render(<App />);
    const dialog = await openComposer(user, 'premise');

    await user.click(within(dialog).getByRole('button', { name: /^A sentence/ }));
    await user.selectOptions(within(dialog).getByLabelText('Who or what?'), 'name');
    await user.selectOptions(within(dialog).getByLabelText('Choose a name'), 'socrates');
    await user.selectOptions(within(dialog).getByLabelText('Choose a word'), 'Man');

    await user.click(within(dialog).getByRole('button', { name: 'and…' }));
    const words = within(dialog).getAllByLabelText('Choose a word');
    await user.selectOptions(words[1], 'Mortal');

    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'Socrates is both a man and mortal.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));

    expect(claimTexts()).toContain('Socrates is both a man and mortal.');
    expect(screen.getByText('man(Socrates) ∧ mortal(Socrates)')).toBeTruthy();
  });

  it('builds a bare quantifier without a kind', async () => {
    const user = userEvent.setup();
    render(<App />);
    const dialog = await openComposer(user, 'conclusion');

    await user.click(within(dialog).getByRole('button', { name: /^A sentence/ }));
    await user.selectOptions(within(dialog).getByLabelText('Who or what?'), 'some');
    await user.selectOptions(within(dialog).getByLabelText('Choose a word'), 'Mortal');
    await user.click(within(dialog).getByRole('button', { name: 'not' }));

    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'Something is not mortal.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));

    expect(claimTexts()).toContain('Something is not mortal.');
  });

  it('builds a definition with a relational criterion', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Words' }));
    const panel = await screen.findByRole('dialog', { name: 'Words in this argument' });
    const addWord = async (label: string, phrase: string, arity: 1 | 2 = 1): Promise<void> => {
      await user.type(within(panel).getByLabelText('New word'), label);
      await user.selectOptions(within(panel).getByLabelText('About'), String(arity));
      if (phrase) await user.type(within(panel).getByLabelText("How you'd say it (optional)"), phrase);
      await user.click(within(panel).getAllByRole('button', { name: 'Add' })[0]);
    };
    await addWord('rich', 'is a rich person');
    await addWord('knows', 'knows', 2);
    await addWord('nepo baby', 'is a nepo baby');
    await user.type(within(panel).getByLabelText('New name'), 'David');
    await user.click(within(panel).getAllByRole('button', { name: 'Add' })[1]);
    await user.click(within(panel).getByRole('button', { name: 'Close' }));

    const dialog = await openComposer(user, 'definition');
    await user.selectOptions(within(dialog).getByLabelText('The word being defined'), 'nepoBaby');
    await user.selectOptions(within(dialog).getByLabelText('Choose a word'), 'knows');
    await user.selectOptions(within(dialog).getByLabelText('Which thing'), 'some');
    await user.selectOptions(within(dialog).getByLabelText('The kind'), 'rich');

    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'A thing is a nepo baby exactly when it knows a rich person.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));

    expect(region('Definitions').getAllByRole('textbox')).toHaveLength(1);
    expect(claimTexts()).toContain('A thing is a nepo baby exactly when it knows a rich person.');
  });

  it('writes the formula in the argument’s own words, not leftover symbols', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByText('∀x.(man(x) → mortal(x))')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Words' }));
    const panel = await screen.findByRole('dialog', { name: 'Words in this argument' });
    const label = within(panel).getByLabelText('The word man');
    await user.clear(label);
    await user.type(label, 'backstage pass holder');
    await user.click(within(panel).getByRole('button', { name: 'Close' }));

    expect(screen.getByText('∀x.(backstage pass holder(x) → mortal(x))')).toBeTruthy();
  });

  it('builds a self-relation', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Words' }));
    const panel = await screen.findByRole('dialog', { name: 'Words in this argument' });
    await user.type(within(panel).getByLabelText('New word'), 'pays more tax than');
    await user.selectOptions(within(panel).getByLabelText('About'), '2');
    await user.type(
      within(panel).getByLabelText("How you'd say it (optional)"),
      'pays more tax than',
    );
    await user.click(within(panel).getAllByRole('button', { name: 'Add' })[0]);
    await user.click(within(panel).getByRole('button', { name: 'Close' }));

    const dialog = await openComposer(user, 'premise');
    await user.click(within(dialog).getByRole('button', { name: /^A sentence/ }));
    await user.selectOptions(within(dialog).getByLabelText('Who or what?'), 'no');
    await user.selectOptions(within(dialog).getByLabelText('Choose a word'), 'paysMoreTaxThan');
    await user.selectOptions(within(dialog).getByLabelText('Which thing'), 'self');

    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'Nothing pays more tax than itself.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));

    expect(claimTexts()).toContain('Nothing pays more tax than itself.');
  });

  it('reopens a sentence and updates it in place', async () => {
    const user = userEvent.setup();
    render(<App />);
    const edits = region('Premises').getAllByRole('button', { name: 'edit' });
    await user.click(edits[1]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit the sentence' });

    await user.selectOptions(within(dialog).getByLabelText('Choose a word'), 'Mortal');
    await user.click(within(dialog).getByRole('button', { name: 'Update the sentence' }));

    expect(claimTexts()).toContain('Socrates is mortal.');
    expect(region('Premises').getAllByRole('textbox')).toHaveLength(2);
  });

  it('closes a panel when you click outside it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Words' }));
    const panel = await screen.findByRole('dialog', { name: 'Words in this argument' });
    await user.click(panel);
    expect(screen.queryByRole('dialog', { name: 'Words in this argument' })).toBeNull();
  });

  it('closes the wording menu when you click elsewhere', async () => {
    const user = userEvent.setup();
    render(<App />);
    const [first] = screen.getAllByRole('button', { name: 'say it another way' });
    await user.click(first);
    expect(screen.getByRole('listbox')).toBeTruthy();
    await user.click(screen.getByLabelText('Open an example'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('writes the wording list in the words chosen for this sentence', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Words' }));
    const panel = await screen.findByRole('dialog', { name: 'Words in this argument' });
    const label = within(panel).getByLabelText('The word man');
    await user.clear(label);
    await user.type(label, 'backstage pass holder');
    await user.click(within(panel).getByRole('button', { name: 'Close' }));

    const dialog = await openComposer(user, 'premise');
    await user.click(within(dialog).getByRole('button', { name: /^A sentence/ }));
    await user.selectOptions(within(dialog).getByLabelText('the kind'), 'Man');
    await user.selectOptions(within(dialog).getByLabelText('Choose a word'), 'Mortal');
    expect(
      within(dialog).getByRole('button', { name: 'Every backstage pass holder is mortal.' }),
    ).toBeTruthy();
  });

  it('writes names in the formula too, not their internal symbols', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Words' }));
    const panel = await screen.findByRole('dialog', { name: 'Words in this argument' });
    const field = within(panel).getByLabelText('The name Socrates');
    await user.clear(field);
    await user.type(field, 'Priya');
    await user.click(within(panel).getByRole('button', { name: 'Close' }));

    expect(screen.getByText('man(Priya)')).toBeTruthy();
  });

  it('shows the saved text so it can be copied without a download', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const jsonDialog = await screen.findByRole('dialog', { name: 'Save a copy' });
    const json = (within(jsonDialog).getByLabelText('Save a copy text') as HTMLTextAreaElement).value;
    expect(json).toContain('"version": 6');
    expect(json).toContain('Every man is mortal.');

    await user.click(within(jsonDialog).getByRole('button', { name: 'Copy' }));
    expect(within(jsonDialog).getByText(/Copied to the clipboard|press Ctrl\+C/)).toBeTruthy();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Save a copy' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'markdown' }));
    const markdownDialog = await screen.findByRole('dialog', { name: 'Markdown copy' });
    const markdown = (within(markdownDialog).getByLabelText('Markdown copy text') as HTMLTextAreaElement)
      .value;
    expect(markdown).toContain('## Definitions');
    expect(markdown).toContain('## Premises');
    expect(markdown).toContain('C1. Socrates is mortal.');
    expect(markdown).toContain('**Must be true.**');
  });

  it('shows a parse error inside the formula field instead of losing the sentence', async () => {
    const user = userEvent.setup();
    render(<App />);
    const formulaButtons = screen.getAllByRole('button', { name: 'formula' });
    await user.click(formulaButtons[0]);
    const field = screen.getByLabelText('The formula');
    await user.clear(field);
    await user.type(field, '∀x(');
    await user.click(screen.getByRole('button', { name: 'Use this formula' }));
    expect(screen.getByText(/I expected a sentence here/i)).toBeTruthy();
    expect(claimTexts()[0]).toBe('Every man is mortal.');
  });
});

describe('the assumptions panel', () => {
  it('shows repairs that only empty a kind separately, without offering them', () => {
    const formula = (source: string) => {
      const parsed = parseFormula(source);
      if (!parsed.formula) throw new Error(source);
      return parsed.formula;
    };
    const vocabulary = {
      words: {
        Monarchic: {
          symbol: 'Monarchic',
          arity: 1 as const,
          label: 'monarchy',
          one: 'is a monarchy',
          many: 'are monarchies',
          noun: 'monarchy',
          nouns: 'monarchies',
        },
        Republican: {
          symbol: 'Republican',
          arity: 1 as const,
          label: 'republic',
          one: 'is a republic',
          many: 'are republics',
          noun: 'republic',
          nouns: 'republics',
        },
      },
      constants: {},
    };

    render(
      <AssumptionCards
        assumptions={{
          singles: [],
          pairs: [],
          hollow: [
            { formulas: [formula('∀x(Monarchic(x) → Republican(x))')], empties: 'Monarchic' },
          ],
          exhausted: false,
          checked: 12,
        }}
        vocabulary={vocabulary}
        onAdd={() => {}}
        onAddBoth={() => {}}
      />,
    );

    expect(screen.getByText('No missing premise found')).toBeTruthy();
    expect(screen.getByText(/Each one really does make the conclusion follow/)).toBeTruthy();
    expect(screen.getByText(/would leave no monarchies/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add as a premise' })).toBeNull();
  });
});
