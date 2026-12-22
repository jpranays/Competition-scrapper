import { z } from 'zod';
import {
  COMPETITION_TYPES,
  EVENT_MODES,
  PARTICIPATION_TYPES,
  SINGING_STYLES,
} from './enums';

/**
 * Structured output contract for AI (and heuristic) extraction of a competition
 * announcement. Every field is nullable: the extractor must use null rather than
 * guess. Dates are ISO calendar dates (YYYY-MM-DD) in Indian local time.
 */

const isoDate = z.iso.date().describe('Calendar date in YYYY-MM-DD, exactly as stated in the source, or null');
const nDate = isoDate.nullable();
const nStr = z.string().nullable();
const nInt = z.number().int().nullable();

export const extractedRoundSchema = z.object({
  round_number: nInt.describe('1-based round number if stated or implied by order'),
  name: nStr.describe('Round name as written, e.g. "Round 1 – Online audition"'),
  kind: z.enum(['audition', 'semi_final', 'final', 'workshop', 'other']).nullable(),
  mode: z.enum(EVENT_MODES).nullable(),
  start_date: nDate,
  end_date: nDate.describe('Last date of the round; same as start_date for single-day rounds; null if unknown'),
  venue: nStr,
  city: nStr,
  online_platform: nStr.describe('e.g. "Google Meet", "Zoom", "video submission via WhatsApp"'),
  submission_requirements: nStr.describe('Video/audio submission requirements if stated'),
  song_duration: nStr.describe('Required performance duration, e.g. "2-3 minutes"'),
  notes: nStr,
});
export type ExtractedRound = z.infer<typeof extractedRoundSchema>;

export const fieldEvidenceSchema = z.object({
  field: z.string().describe('Dot path of the field, e.g. "registration.deadline"'),
  quote: z.string().describe('Verbatim text from the source supporting the value (max ~200 chars)'),
  kind: z.enum(['stated', 'inferred']).describe('"stated" if explicitly written; "inferred" if interpreted'),
});

export const extractionSchema = z.object({
  is_singing_opportunity: z
    .boolean()
    .describe('True only if the content announces a singing/vocal competition, audition, contest or talent hunt that singers can enter'),
  relevance_reason: z.string().describe('One short sentence explaining the is_singing_opportunity decision'),
  title: nStr.describe('Competition name exactly as written (transliterate only if needed)'),
  organizer: nStr,
  description: nStr.describe('1-3 sentence neutral summary written from stated facts only'),
  competition_type: z.enum(COMPETITION_TYPES).nullable(),
  styles: z.array(z.enum(SINGING_STYLES)).describe('Singing styles explicitly accepted; empty if not stated'),
  languages: z.array(z.string()).describe('Song languages allowed, if stated'),
  detected_languages: z.array(z.string()).describe('Languages the announcement itself is written in'),
  location: z.object({
    city: nStr,
    state: nStr,
    country: nStr.describe('Country of the in-person rounds, in English, e.g. "India". May be derived from a named city or venue. Null if unclear or fully online'),
    venue: nStr,
    mode: z.enum(EVENT_MODES).nullable(),
  }),
  eligibility: z.object({
    min_age: nInt,
    max_age: nInt,
    gender_restriction: z.enum(['female', 'male', 'other']).nullable().describe('Only if explicitly restricted'),
    student_status: z.enum(['students_only', 'professionals_only', 'amateurs_only']).nullable(),
    experience_requirement: nStr,
    participation_types: z.array(z.enum(PARTICIPATION_TYPES)).describe('solo/duet/group if stated; empty if not stated'),
    residence_country: nStr.describe('Only if entry is explicitly limited to people living in or citizens of one country: that country, in English'),
    other_restrictions: z.array(z.string()),
  }),
  registration: z.object({
    opens_on: nDate,
    deadline: nDate.describe('Last date to register or submit entries'),
    fee_inr: z.number().nonnegative().nullable().describe('Registration fee in INR; 0 only if explicitly free'),
    fee_text: nStr,
    url: nStr.describe('Registration URL only if literally present in the source'),
    phones: z.array(z.string()).describe('Contact phone numbers exactly as written'),
    emails: z.array(z.string()),
    instructions: nStr,
  }),
  rounds: z.array(extractedRoundSchema),
  final_event: z.object({
    date: nDate,
    venue: nStr,
    city: nStr,
  }),
  prizes: z.object({
    total_prize_inr: z.number().nonnegative().nullable().describe('Total cash prize pool in INR (e.g. "30 lakh" = 3000000)'),
    prize_text: nStr,
    certificates: z.boolean().nullable(),
    benefits: z.array(z.string()),
  }),
  evidence: z.array(fieldEvidenceSchema).describe('Supporting quotes for the most important fields'),
  original_text: nStr.describe('Verbatim transcription of all readable text in the source, preserving the original script'),
  overall_confidence: z.number().min(0).max(1).describe('0-1 confidence that the extracted fields are correct'),
});
export type Extraction = z.infer<typeof extractionSchema>;

export function emptyExtraction(): Extraction {
  return {
    is_singing_opportunity: false,
    relevance_reason: '',
    title: null,
    organizer: null,
    description: null,
    competition_type: null,
    styles: [],
    languages: [],
    detected_languages: [],
    location: { city: null, state: null, country: null, venue: null, mode: null },
    eligibility: {
      min_age: null,
      max_age: null,
      gender_restriction: null,
      student_status: null,
      experience_requirement: null,
      participation_types: [],
      residence_country: null,
      other_restrictions: [],
    },
    registration: { opens_on: null, deadline: null, fee_inr: null, fee_text: null, url: null, phones: [], emails: [], instructions: null },
    rounds: [],
    final_event: { date: null, venue: null, city: null },
    prizes: { total_prize_inr: null, prize_text: null, certificates: null, benefits: [] },
    evidence: [],
    original_text: null,
    overall_confidence: 0,
  };
}
