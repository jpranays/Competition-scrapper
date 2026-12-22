import type { CompetitionInput, DiscoverySourceType } from '@surtaal/shared';

/**
 * Reference opportunity: the GenZ Sampurna Vande Mataram poster (transcribed below).
 * Only facts printed on the poster are recorded — no eligibility and no registration
 * link — and the record is flagged as needing source verification. Note: the original
 * brief said ₹30,00,000 in prizes; the poster itself says INR 3,00,000.
 */
export const REFERENCE_POSTER_TEXT = `नागरिक सोशल फाउंडेशन — देश प्रथम
राग राह
GenZ Sampurna Vande Mataram
Singing and Music Competition
ROUND 1 – ONLINE AUDITION
Submit your video by 25 December 2026
ROUND 2 – For participants who can come to Pune
Offline Audition
9th & 10th January 2027
Fergusson College, Pune
ROUND 2 – For participants who cannot come to Pune
Online audition live
9th & 10th January 2027 on Google meet
ROUND 3 – GRAND FINALE
17 January 2027
Bal Gandharva, Pune
Total Cash Prizes Worth
INR 3,00,000/-
Mail us at: nagariksocialfoundation@gmail.com
Follow us on: nagariksocialfoundation
Contact for more information : 8484040982/9049133381`;

export const REFERENCE_COMPETITION: CompetitionInput = {
  title: 'GenZ Sampurna Vande Mataram – Singing and Music Competition',
  organizerName: 'Nagarik Social Foundation',
  description: 'Singing and music competition with an online video round, offline/online auditions in Pune and a grand finale at Bal Gandharva, Pune.',
  competitionType: 'competition',
  styles: ['patriotic'],
  languages: [],
  mode: 'hybrid',
  city: 'Pune',
  state: 'Maharashtra',
  venue: 'Fergusson College, Pune',
  finaleDate: '2027-01-17',
  finaleVenue: 'Bal Gandharva, Pune',
  totalPrizeInr: 300_000,
  prizeText: 'Total cash prizes worth INR 3,00,000/-',
  certificates: null,
  benefits: [],
  registration: {
    opensOn: null,
    deadline: '2026-12-25',
    feeInr: null,
    feeText: null,
    url: null,
    phones: ['8484040982', '9049133381'],
    emails: ['nagariksocialfoundation@gmail.com'],
    instructions: 'Round 1: submit your audition video before the deadline. Contact the organisers by phone or email to register.',
  },
  eligibility: {
    minAge: null,
    maxAge: null,
    genderRestriction: null,
    studentStatus: null,
    experienceRequirement: null,
    participationTypes: [],
    otherRestrictions: [],
  },
  rounds: [
    { roundNumber: 1, name: 'Round 1 – Online audition (video submission)', kind: 'audition', mode: 'online', startDate: null, endDate: '2026-12-25', venue: null, city: null, onlinePlatform: null, submissionRequirements: 'Audition video', songDuration: null, notes: 'Video submission deadline' },
    { roundNumber: 2, name: 'Round 2 – Audition', kind: 'audition', mode: 'hybrid', startDate: '2027-01-09', endDate: '2027-01-10', venue: 'Fergusson College, Pune', city: 'Pune', onlinePlatform: 'Google Meet', submissionRequirements: null, songDuration: null, notes: 'Offline at Fergusson College for participants who can come to Pune; live on Google Meet for those who cannot' },
    { roundNumber: 3, name: 'Grand finale', kind: 'final', mode: 'offline', startDate: '2027-01-17', endDate: '2027-01-17', venue: 'Bal Gandharva, Pune', city: 'Pune', onlinePlatform: null, submissionRequirements: null, songDuration: null, notes: null },
  ],
};

export const SEED_SOURCES: { key: string; type: DiscoverySourceType; name: string; description: string; config: Record<string, unknown>; enabled: boolean }[] = [
  { key: 'brave', type: 'brave_search', name: 'Brave Search (web index)', description: 'Keyword searches over the public web, including indexed Instagram/Facebook captions.', config: { freshness: 'pm' }, enabled: true },
  { key: 'serpapi', type: 'serpapi', name: 'Google results via SerpApi', description: 'Google search results for the configured keywords.', config: {}, enabled: true },
  { key: 'serper', type: 'serper', name: 'Google results via Serper', description: 'Google search results from a one-time allowance, spread out over several months.', config: {}, enabled: true },
  { key: 'tavily', type: 'tavily', name: 'Tavily web search', description: 'General web search. Handles most English searches.', config: {}, enabled: true },
  { key: 'exa', type: 'exa', name: 'Exa search by meaning', description: 'Finds pages that describe a competition without using the exact search words.', config: {}, enabled: true },
  { key: 'youtube', type: 'youtube', name: 'YouTube announcements', description: 'Recent YouTube videos announcing auditions (Data API v3).', config: { maxQueries: 4 }, enabled: true },
  { key: 'rss', type: 'rss', name: 'RSS / event feeds', description: 'Event and news feeds. Add feed URLs in config.feeds.', config: { feeds: [] }, enabled: true },
  { key: 'websites', type: 'website', name: 'Academy & event websites', description: 'Pages of music academies, cultural organisations and event listings. Add URLs in config.urls.', config: { urls: [], maxLinksPerPage: 10 }, enabled: true },
  { key: 'telegram-channels', type: 'telegram_channel', name: 'Telegram channels', description: 'Public channels where the bot is an admin. Add channel ids in config.channelIds.', config: { channelIds: [] }, enabled: true },
  { key: 'telegram-bot', type: 'telegram_bot', name: 'Telegram bot forwards', description: 'Posters, PDFs, links and posts forwarded to the bot by users.', config: {}, enabled: true },
  { key: 'web-submissions', type: 'manual_submission', name: 'Web submissions', description: 'Posters, links and text submitted from the web app.', config: {}, enabled: true },
  { key: 'instagram', type: 'instagram_submission', name: 'Instagram (via user forwarding)', description: 'Instagram cannot be scraped. Users submit post links with a screenshot, or forward posts to the bot; public captions also appear via web search.', config: {}, enabled: true },
  { key: 'facebook', type: 'facebook_submission', name: 'Facebook (via user forwarding)', description: 'Facebook pages/groups require Meta app review for API access. Users submit links with a screenshot.', config: {}, enabled: true },
];
