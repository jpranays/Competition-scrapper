import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { OpportunityCard as Card } from '@surtaal/shared';
import { deadlineInfo } from '../../lib/utils';
import { Countdown, MatchMeter, VerificationBadge } from './bits';
import { OpportunityCard } from './opportunity-card';
import { TaalStrip } from './taal-strip';

const card: Card = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'genz',
  title: 'GenZ Sampurna Vande Mataram – Singing and Music Competition',
  organizerName: null,
  city: 'Pune',
  state: 'Maharashtra',
  mode: 'hybrid',
  styles: ['patriotic'],
  competitionType: 'competition',
  registrationDeadline: '2026-12-25',
  finaleDate: '2027-01-17',
  feeInr: null,
  totalPrizeInr: 3_000_000,
  prizeText: null,
  posterUrl: null,
  verificationStatus: 'needs_verification',
  status: 'discovered',
  confidence: 0.9,
  primarySourceUrl: 'https://www.instagram.com/p/abc/',
  primarySourcePlatform: 'instagram',
  firstDiscoveredAt: new Date().toISOString(),
  isNew: true,
  match: { score: 92, label: 'Excellent match', eligibility: 'eligible', registrationOpen: true, reasons: [] },
  tracking: null,
};

const wrap = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>{ui}</MemoryRouter>
  </QueryClientProvider>
);

describe('deadlineInfo', () => {
  it('classifies urgency', () => {
    expect(deadlineInfo('2026-12-21', '2026-12-21')).toMatchObject({ days: 0, urgency: 'today' });
    expect(deadlineInfo('2026-12-23', '2026-12-21')).toMatchObject({ days: 2, urgency: 'urgent' });
    expect(deadlineInfo('2026-12-27', '2026-12-21')).toMatchObject({ urgency: 'soon' });
    expect(deadlineInfo('2027-02-01', '2026-12-21')).toMatchObject({ urgency: 'open' });
    expect(deadlineInfo('2026-12-01', '2026-12-21')).toMatchObject({ urgency: 'closed', label: 'Registration closed' });
    expect(deadlineInfo(null)).toMatchObject({ urgency: 'unknown', label: 'Deadline not stated' });
  });
});

describe('opportunity components', () => {
  it('shows a closed deadline as text, not a countdown', () => {
    render(<Countdown deadline="2000-01-01" />);
    expect(screen.getByText('Registration closed')).toBeInTheDocument();
  });

  it('renders an accessible match meter and ineligibility', () => {
    const { rerender } = render(<MatchMeter match={card.match} />);
    expect(screen.getByRole('meter', { name: 'Match score' })).toHaveAttribute('aria-valuenow', '92');
    rerender(<MatchMeter match={{ ...card.match!, eligibility: 'ineligible', score: 20 }} />);
    expect(screen.getByText('Not eligible')).toBeInTheDocument();
  });

  it('labels unverified listings', () => {
    render(<VerificationBadge status="needs_verification" />);
    expect(screen.getByText('Unverified')).toBeInTheDocument();
  });

  it('renders a card with title link, location, prize and original source', () => {
    render(wrap(<OpportunityCard o={card} />));
    expect(screen.getByRole('link', { name: card.title })).toHaveAttribute('href', `/opportunities/${card.id}`);
    expect(screen.getByText('Pune + online')).toBeInTheDocument();
    expect(screen.getByText('₹30 lakh in prizes')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Instagram/ })).toHaveAttribute('href', 'https://www.instagram.com/p/abc/');
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('plots deadlines on the 30-day strip and ignores ones outside it', () => {
    render(wrap(<TaalStrip today="2026-12-21" items={[card, { ...card, id: 'x', title: 'Far away', registrationDeadline: '2027-06-01' }]} />));
    expect(screen.getByText('1 to watch')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: card.title })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Far away' })).not.toBeInTheDocument();
  });
});
