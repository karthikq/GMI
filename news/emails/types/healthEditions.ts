export interface EditionStory {
  id: string;
  tag: string;
  title: string;
  summary: string;
  readTime: string;
  url: string;
  imageUrl?: string;
  imageAlt?: string;
}

export interface FooterLinks {
  preferencesUrl: string;
  viewInBrowserUrl: string;
  unsubscribeUrl: string;
}

export interface HealthImage {
  url: string;
  alt: string;
}

export interface SocialLink {
  label: string;
  url: string;
}

export interface LifestyleHabit {
  icon: string;
  label: string;
  desc: string;
}

export interface EditorialNewspaperProps extends FooterLinks {
  issueNumber: string;
  dateLabel: string;
  headline: string;
  leadImageUrl: string;
  wellnessTips: EditionStory[];
  herbalSidebarTitle: string;
  herbalSidebarCopy: string;
  recipes: EditionStory[];
}

export interface LifestyleHabitsProps extends FooterLinks {
  tagline: string;
  habits: LifestyleHabit[];
  quote?: string;
  noteToSelf?: string;
  galleryImages: HealthImage[];
}

export interface IllustratedWellnessProps extends FooterLinks {
  monthLabel: string;
  editionSubtitle: string;
  badgeCount: number;
  reflections: EditionStory[];
  habitsAndTips: EditionStory[];
  bookRecs: EditionStory[];
  seasonalActivities: EditionStory[];
  quoteOfMonth?: string;
  socialLinks: SocialLink[];
}

export interface AthleticActiveBlock {
  getOutAndMove: EditionStory;
  flexibleAndFunctional: EditionStory;
  teamworkAndCommunity: EditionStory;
}

export interface AthleticActiveProps extends FooterLinks {
  logoUrl: string;
  tagline: string;
  ctaLabel: string;
  ctaUrl: string;
  blocks: AthleticActiveBlock;
  socialLinks: SocialLink[];
}

export interface WellnessJournalProps extends FooterLinks {
  journalTitle: string;
  heroImageUrl: string;
  heroTitle: string;
  heroSummary: string;
  ctaLabel: string;
  ctaUrl: string;
  cards: EditionStory[];
  hexSwatches: string[];
}
