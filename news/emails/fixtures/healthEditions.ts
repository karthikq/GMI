import type {
  AthleticActiveProps,
  EditorialNewspaperProps,
  IllustratedWellnessProps,
  LifestyleHabitsProps,
  WellnessJournalProps,
} from "../types/healthEditions";

const site = "https://goodmorningindian.com";
const image = (photoId: string, width = 900) =>
  `https://images.unsplash.com/${photoId}?auto=format&fit=crop&w=${width}&q=82`;
const footerLinks = {
  preferencesUrl: `${site}/profile?view=reader`,
  viewInBrowserUrl: `${site}/newsletters`,
  unsubscribeUrl: `${site}/newsletters`,
};

export const editorialNewspaperSample: EditorialNewspaperProps = {
  ...footerLinks,
  issueNumber: "01",
  dateLabel: "Sunday, 28 December 2026",
  headline: "A gentler start to the year",
  leadImageUrl: image("photo-1506126613408-eca07ce68773"),
  wellnessTips: [
    {
      id: "morning-light",
      tag: "Daily rhythm",
      title: "Let the morning light in",
      summary: "A little daylight and an unhurried first cup can make a calmer beginning.",
      readTime: "3 min read",
      url: `${site}/health/morning-light`,
    },
    {
      id: "small-walk",
      tag: "Movement",
      title: "The case for a short walk",
      summary: "A practical guide to adding a comfortable walk to an ordinary day.",
      readTime: "4 min read",
      url: `${site}/health/short-walk`,
    },
  ],
  herbalSidebarTitle: "Herbal notes: ginger",
  herbalSidebarCopy:
    "A familiar kitchen ingredient, ginger brings warmth and a bright, peppery note to winter cooking. Enjoy it as food or tea; it is not a substitute for medical care.",
  recipes: [
    {
      id: "citrus-oats",
      tag: "Breakfast",
      title: "Citrus & toasted oat bowl",
      summary: "A simple, flexible breakfast with seasonal fruit and toasted oats.",
      readTime: "15 min",
      url: `${site}/food/citrus-oat-bowl`,
      imageUrl: image("photo-1512621776951-a57141f2eefd", 420),
      imageAlt: "A colorful bowl of fresh seasonal ingredients",
    },
    {
      id: "warm-lentils",
      tag: "Supper",
      title: "Warm lentils with greens",
      summary: "A comforting one-pot meal for a slow evening at home.",
      readTime: "30 min",
      url: `${site}/food/warm-lentils`,
      imageUrl: image("photo-1547592180-85f173990554", 420),
      imageAlt: "A bowl of vegetables and grains",
    },
  ],
};

export const lifestyleHabitsSample: LifestyleHabitsProps = {
  ...footerLinks,
  tagline: "Small rituals for a more spacious day",
  habits: [
    { icon: "☀", label: "Begin with light", desc: "Open a window, step outside, and give the day a quiet minute." },
    { icon: "◌", label: "Take a movement break", desc: "Stretch or walk between tasks at a pace that feels good." },
    { icon: "⌂", label: "Make room to unwind", desc: "Create a small evening cue that helps work feel finished." },
  ],
  quote: "“Almost everything will work again if you unplug it for a few minutes, including you.”",
  noteToSelf: "Rest is part of the plan. I can make progress without rushing every hour.",
  galleryImages: [
    { url: image("photo-1470252649378-9c29740c9fa8", 600), alt: "Soft sunrise over a quiet landscape" },
    { url: image("photo-1544367567-0f2fcb009e0b", 600), alt: "A person practicing a gentle yoga stretch" },
    { url: image("photo-1500530855697-b586d89ba3ee", 600), alt: "A peaceful green path through nature" },
  ],
};

export const illustratedWellnessSample: IllustratedWellnessProps = {
  ...footerLinks,
  monthLabel: "December 2026",
  editionSubtitle: "A little more room for rest, play and connection",
  badgeCount: 4,
  reflections: [
    {
      id: "year-end-reflection",
      tag: "Reflect",
      title: "Keep the moments that mattered",
      summary: "A few prompts for looking back without turning reflection into a scorecard.",
      readTime: "5 min read",
      url: `${site}/wellness/year-end-reflection`,
      imageUrl: image("photo-1499209974431-9dddcece7f88", 420),
      imageAlt: "Friends sharing a quiet moment outdoors",
    },
  ],
  habitsAndTips: [
    {
      id: "everyday-reset",
      tag: "Try this",
      title: "A two-minute reset",
      summary: "Pause, soften your shoulders and notice what would help next.",
      readTime: "2 min read",
      url: `${site}/wellness/two-minute-reset`,
      imageUrl: image("photo-1544367567-0f2fcb009e0b", 420),
      imageAlt: "A person practicing a gentle stretch",
    },
  ],
  bookRecs: [
    {
      id: "reading-list",
      tag: "Read",
      title: "Books for slower evenings",
      summary: "Four thoughtful reads for curiosity, companionship and a change of pace.",
      readTime: "6 min read",
      url: `${site}/wellness/slow-evening-books`,
      imageUrl: image("photo-1512820790803-83ca734da794", 420),
      imageAlt: "A stack of books in warm natural light",
    },
  ],
  seasonalActivities: [
    {
      id: "winter-gathering",
      tag: "Together",
      title: "Make a small winter gathering",
      summary: "Low-pressure ideas for bringing neighbors and friends around the table.",
      readTime: "4 min read",
      url: `${site}/wellness/winter-gathering`,
      imageUrl: image("photo-1511795409834-ef04bbd61622", 420),
      imageAlt: "A welcoming table set for a shared meal",
    },
  ],
  quoteOfMonth: "“Almost everything will work again if you unplug it for a few minutes, including you.”",
  socialLinks: [
    { label: "Instagram", url: "https://www.instagram.com/goodmorningindian/" },
    { label: "YouTube", url: "https://www.youtube.com/" },
    { label: "Website", url: site },
  ],
};

export const athleticActiveSample: AthleticActiveProps = {
  ...footerLinks,
  logoUrl: `${site}/logo.png`,
  tagline: "Move in a way that belongs to you.",
  ctaLabel: "Find your next move",
  ctaUrl: `${site}/health/movement`,
  blocks: {
    getOutAndMove: {
      id: "outdoor-movement",
      tag: "01 / Outdoors",
      title: "Get Out & Move",
      summary: "Take the long way home or find a nearby green space. Start where you are and choose a pace that feels comfortable.",
      readTime: "4 min read",
      url: `${site}/health/outdoor-movement`,
      imageUrl: image("photo-1500530855697-b586d89ba3ee", 620),
      imageAlt: "A green trail leading into the hills",
    },
    flexibleAndFunctional: {
      id: "everyday-mobility",
      tag: "02 / Mobility",
      title: "Flexible & Functional",
      summary: "Simple mobility ideas for the spaces between meetings, errands and everything else on the calendar.",
      readTime: "5 min read",
      url: `${site}/health/everyday-mobility`,
      imageUrl: image("photo-1544367567-0f2fcb009e0b", 620),
      imageAlt: "A person stretching on a yoga mat",
    },
    teamworkAndCommunity: {
      id: "team-sport",
      tag: "03 / Community",
      title: "Teamwork & Community",
      summary: "The best reason to join a local game may be the people you meet along the way.",
      readTime: "6 min read",
      url: `${site}/health/team-sport`,
      imageUrl: image("photo-1517649763962-0c623066013b", 620),
      imageAlt: "Cyclists riding together on an open road",
    },
  },
  socialLinks: [
    { label: "Instagram", url: "https://www.instagram.com/goodmorningindian/" },
    { label: "Website", url: site },
  ],
};

export const wellnessJournalSample: WellnessJournalProps = {
  ...footerLinks,
  journalTitle: "The Wellness Journal",
  heroImageUrl: image("photo-1470252649378-9c29740c9fa8"),
  heroTitle: "A small ritual for the in-between",
  heroSummary: "A gentle pause can be as simple as noticing the light, making a warm drink and letting one thing wait.",
  ctaLabel: "Read the journal",
  ctaUrl: `${site}/health/wellness-journal`,
  cards: [
    {
      id: "garden-pause",
      tag: "Field notes",
      title: "The restorative art of tending a garden",
      summary: "A hands-in-the-soil practice for noticing small changes through the season.",
      readTime: "5 min read",
      url: `${site}/wellness/garden-pause`,
      imageUrl: image("photo-1501004318641-b39e6451bec6", 520),
      imageAlt: "Green leaves in a sunlit garden",
    },
    {
      id: "tea-ritual",
      tag: "Daily ritual",
      title: "Make a cup of tea, without multitasking",
      summary: "A sensory pause to bring a little attention back to the present.",
      readTime: "3 min read",
      url: `${site}/wellness/tea-ritual`,
      imageUrl: image("photo-1544787219-7f47ccb76574", 520),
      imageAlt: "A warm cup of tea on a wooden table",
    },
    {
      id: "nature-journal",
      tag: "Journal prompt",
      title: "Notice one thing changing outdoors",
      summary: "A short prompt for paying attention to the season just outside your door.",
      readTime: "2 min read",
      url: `${site}/wellness/nature-journal`,
    },
    {
      id: "quiet-evening",
      tag: "Slow living",
      title: "Build a softer landing at day’s end",
      summary: "A few practical ways to make evenings feel less like another task list.",
      readTime: "4 min read",
      url: `${site}/wellness/quiet-evening`,
    },
  ],
  hexSwatches: ["#2F5233", "#9BAF8C", "#C8D6B8", "#EEF3EC"],
};
