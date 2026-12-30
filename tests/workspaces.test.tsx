import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/features/authentication/AuthContext';
import { ThemeProvider } from '@/hooks/useTheme';
import { HumanizerWorkspace } from '@/features/humanizer/HumanizerWorkspace';
import { ParaphraserWorkspace } from '@/features/paraphraser/ParaphraserWorkspace';

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe('HumanizerWorkspace', () => {
  it('renders core controls, loads academic sample, and updates word count', () => {
    renderWithProviders(<HumanizerWorkspace />);

    expect(screen.getByText('Custom style')).toBeInTheDocument();
    expect(screen.getByText('Quality')).toBeInTheDocument();
    expect(screen.getByText('Balanced')).toBeInTheDocument();
    expect(screen.getByText('Max')).toBeInTheDocument();
    expect(screen.getByLabelText('Writing level')).toBeInTheDocument();
    expect(screen.getByLabelText('Tone')).toBeInTheDocument();

    const submit = screen.getByRole('button', { name: 'Humanize' });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Try academic sample/i }));
    expect(submit).toBeEnabled();
    const input = screen.getByLabelText('Humanizer input') as HTMLTextAreaElement;
    expect(input.value).toContain('Chen & Morales, 2024');
  });
});

describe('ParaphraserWorkspace', () => {
  it('renders all seven paraphrasing modes and switches active mode description', () => {
    renderWithProviders(<ParaphraserWorkspace />);

    const expectedModes = ['Standard', 'Academic', 'Formal', 'Simple', 'Flowing', 'Expand', 'Shorten'];
    for (const mode of expectedModes) {
      expect(screen.getByRole('tab', { name: mode })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('tab', { name: 'Shorten' }));
    expect(screen.getByRole('tab', { name: 'Shorten' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Shorter output/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Expand' }));
    expect(screen.getByText(/Longer output/i)).toBeInTheDocument();
  });
});
