import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';

beforeEach(() => {
  localStorage.clear();
});

function claimTexts(): string[] {
  return screen
    .getAllByRole('textbox')
    .filter((element) => element.classList.contains('claim__text'))
    .map((element) => (element as HTMLTextAreaElement).value);
}

describe('the argument editor', () => {
  it('opens on a complete argument and says it follows', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'It follows.' })).toBeTruthy();
    expect(claimTexts()).toEqual(['Every man is mortal.', 'Socrates is a man.', 'Socrates is mortal.']);
  });

  it('switches to an argument with a premise missing and explains why it fails', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText('Open an example'), 'socrates-gap');
    await user.click(await screen.findByRole('button', { name: 'Replace' }));
    expect(await screen.findByRole('heading', { name: 'It does not follow.' })).toBeTruthy();
    expect(screen.getByText('A situation where the premises hold and the conclusion fails')).toBeTruthy();
    expect(screen.getByText('What the argument is taking for granted')).toBeTruthy();
  });

  it('repairs the argument when the suggested premise is added', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText('Open an example'), 'socrates-gap');
    await user.click(await screen.findByRole('button', { name: 'Replace' }));
    await screen.findByRole('heading', { name: 'It does not follow.' });
    const [first] = screen.getAllByRole('button', { name: 'Add as a premise' });
    expect(first).toBeTruthy();
    await user.click(first);
    expect(await screen.findByRole('heading', { name: 'It follows.' })).toBeTruthy();
    expect(claimTexts()).toHaveLength(3);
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

  it('builds a sentence from shapes and words without any symbols', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Add a sentence/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a sentence' });

    await user.click(within(dialog).getByRole('button', { name: 'All of one kind are the other kind' }));

    const selects = within(dialog).getAllByRole('combobox');
    expect(selects).toHaveLength(2);
    await user.selectOptions(selects[0], 'Mortal');
    await user.selectOptions(selects[1], 'Man');

    await user.click(within(dialog).getByRole('button', { name: 'Every mortal is a man.' }));
    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'Every mortal is a man.',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));
    expect(screen.queryByRole('dialog', { name: 'Add a sentence' })).toBeNull();
    expect(claimTexts()).toContain('Every mortal is a man.');
  });

  it('asks which reading is meant when a wording has two', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /Add a sentence/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a sentence' });

    await user.click(within(dialog).getByRole('button', { name: 'None of one kind are the other kind' }));
    const selects = within(dialog).getAllByRole('combobox');
    await user.selectOptions(selects[0], 'Man');
    await user.selectOptions(selects[1], 'Mortal');

    await user.click(within(dialog).getByRole('button', { name: /Men are not mortal/i }));
    expect(within(dialog).getByText(/Which did you mean\?/i)).toBeTruthy();

    await user.click(within(dialog).getByRole('button', { name: 'Not all of them are' }));
    expect(within(dialog).queryByText(/Which did you mean\?/i)).toBeNull();
    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'Not every man is mortal.',
    );
  });

  it('offers a wording the user adds themselves', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Words' }));
    const panel = await screen.findByRole('dialog', { name: 'Words in this argument' });
    const template = within(panel).getByLabelText('Your wording');
    await user.type(template, 'Only {{B.nouns} {{A.many}');
    expect((template as HTMLInputElement).value).toBe('Only {B.nouns} {A.many}');
    const patternAdd = panel.querySelector('.pattern-add');
    if (!patternAdd) throw new Error('the pattern form is missing');
    await user.click(within(patternAdd as HTMLElement).getByRole('button', { name: 'Add' }));
    expect(within(panel).getByDisplayValue('Only {B.nouns} {A.many}')).toBeTruthy();
    await user.click(within(panel).getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: /Add a sentence/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a sentence' });
    await user.click(within(dialog).getByRole('button', { name: 'All of one kind are the other kind' }));

    const selects = within(dialog).getAllByRole('combobox');
    await user.selectOptions(selects[0], 'Man');
    await user.selectOptions(selects[1], 'Mortal');
    await user.click(within(dialog).getByRole('button', { name: 'Only mortals are men.' }));

    expect((within(dialog).getByLabelText('The sentence') as HTMLInputElement).value).toBe(
      'Only mortals are men.',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));
    expect(claimTexts()).toContain('Only mortals are men.');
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

    await user.click(screen.getByRole('button', { name: /Add a sentence/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a sentence' });
    await user.click(within(dialog).getByRole('button', { name: 'All of one kind are the other kind' }));

    const selects = within(dialog).getAllByRole('combobox');
    await user.selectOptions(selects[0], 'Man');
    await user.selectOptions(selects[1], 'Mortal');
    expect(
      within(dialog).getByRole('button', { name: 'Every backstage pass holder is mortal.' }),
    ).toBeTruthy();
  });

  it('builds a conditional without adding its parts to the argument', async () => {
    const user = userEvent.setup();
    render(<App />);
    const before = claimTexts().length;

    await user.click(screen.getByRole('button', { name: /Add a sentence/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a sentence' });
    await user.click(within(dialog).getByRole('tab', { name: /Two sentences joined/ }));
    await user.click(within(dialog).getByRole('button', { name: 'If one sentence then another' }));

    const part = (index: number) =>
      within(dialog.querySelectorAll('.slot-sentence')[index] as HTMLElement);

    const first = part(0);
    await user.click(first.getByRole('tab', { name: /About one thing/ }));
    await user.click(first.getByRole('button', { name: 'One thing is a certain way' }));
    let selects = part(0).getAllByRole('combobox');
    await user.selectOptions(selects[0], 'socrates');
    await user.selectOptions(selects[1], 'Man');
    await user.click(part(0).getByRole('button', { name: 'Socrates is a man.' }));

    const second = part(1);
    await user.click(second.getByRole('tab', { name: /About one thing/ }));
    await user.click(second.getByRole('button', { name: 'One thing is a certain way' }));
    selects = part(1).getAllByRole('combobox');
    await user.selectOptions(selects[0], 'socrates');
    await user.selectOptions(selects[1], 'Mortal');
    await user.click(part(1).getByRole('button', { name: 'Socrates is mortal.' }));

    await user.click(
      within(dialog).getByRole('button', {
        name: 'If Socrates is a man, then Socrates is mortal.',
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add the sentence' }));

    expect(screen.queryByRole('dialog', { name: 'Add a sentence' })).toBeNull();
    // One new row: the conditional, not its two parts.
    expect(claimTexts()).toHaveLength(before + 1);
    expect(claimTexts()).toContain('If Socrates is a man, then Socrates is mortal.');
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
    expect(json).toContain('"version": 2');
    expect(json).toContain('Every man is mortal.');

    await user.click(within(jsonDialog).getByRole('button', { name: 'Copy' }));
    expect(within(jsonDialog).getByText(/Copied to the clipboard|press Ctrl\+C/)).toBeTruthy();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Save a copy' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'markdown' }));
    const markdownDialog = await screen.findByRole('dialog', { name: 'Markdown copy' });
    const markdown = (within(markdownDialog).getByLabelText('Markdown copy text') as HTMLTextAreaElement)
      .value;
    expect(markdown).toContain('∴ Socrates is mortal.');
    expect(markdown).toContain('**It follows.**');
  });

  it('marks text as the conclusion when asked', async () => {
    const user = userEvent.setup();
    render(<App />);
    const markers = screen.getAllByRole('button', { name: 'make this the conclusion' });
    await user.click(markers[0]);
    expect(screen.getAllByText('conclusion').length).toBeGreaterThan(0);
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
