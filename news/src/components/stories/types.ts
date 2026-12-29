export type SlideType = "content" | "ad";

export interface StorySlide {
  id: string;
  type: SlideType;
  duration: number;
  headline?: string;
  subheadline?: string;
  image?: string;
  video?: string;
  swipeUpUrl?: string;
  adLabel?: string;
}

export interface Story {
  id: string;
  slug: string;
  title: string;
  category: string;
  desk: string;
  age: string;
  coverImage: string;
  isLive?: boolean;
  isPaid?: boolean;
  slides: StorySlide[];
}
