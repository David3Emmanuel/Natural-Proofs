import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '../App';

describe('the shell', () => {
  it('renders the title', () => {
    render(<App />);
    expect(screen.getByText('Natural Proofs')).toBeTruthy();
  });
});
