import type { NotificationPreferencesInput, PreferencesInput, SessionUser } from '@surtaal/shared';

export interface PublicConfig {
  brandName: string;
  brandTagline: string;
  telegramBotUsername: string | null;
  /** False once every allowed account exists. */
  signUpOpen: boolean;
  integrations: { gemini: boolean; ocr: boolean; telegram: boolean; email: boolean; braveSearch: boolean; serpApi: boolean; serper: boolean; tavily: boolean; exa: boolean; youtube: boolean };
}

export interface ProfileBundle {
  profile: {
    displayName: string;
    email: string;
    birthDate: string | null;
    city: string | null;
    state: string | null;
    experienceLevel: 'beginner' | 'intermediate' | 'professional' | null;
    isStudent: boolean | null;
    gender: 'female' | 'male' | 'other' | null;
    bio: string | null;
    onboarded: boolean;
  };
  preferences: PreferencesInput;
  notifications: NotificationPreferencesInput;
  telegram: { linked: boolean; username: string | null; botUsername: string | null; available: boolean };
  emailAvailable: boolean;
}

export interface Submission {
  id: string;
  platform: string;
  url: string | null;
  text: string | null;
  posterUrl: string | null;
  status: 'pending' | 'processing' | 'extracted' | 'linked' | 'needs_review' | 'not_relevant' | 'failed';
  statusDetail: string | null;
  competitionId: string | null;
  submittedAt: string;
  processedAt: string | null;
}

export interface InAppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  competitionId: string | null;
  createdAt: string;
  readAt: string | null;
}

export type { SessionUser };
