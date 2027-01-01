import {
  Button,
  Column,
  Heading,
  Hr,
  Img,
  Link,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { wellnessJournalSample } from "../../fixtures/healthEditions";
import HealthEmailFrame from "../../components/HealthEmailFrame";
import type { EditionStory, WellnessJournalProps } from "../../types/healthEditions";

const serif = "Georgia, 'Times New Roman', serif";

function StoryCard({ story, horizontal = false }: { story: EditionStory; horizontal?: boolean }) {
  const storyContent = (
    <>
      <Text style={{ margin: "0 0 5px", color: "#52734F", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>
        {story.tag} · {story.readTime}
      </Text>
      <Heading as="h3" style={{ margin: "0 0 6px", color: "#27362A", fontFamily: serif, fontSize: horizontal ? 18 : 17, lineHeight: 1.25 }}>
        <Link href={story.url} style={{ color: "inherit", textDecoration: "none" }}>{story.title}</Link>
      </Heading>
      <Text style={{ margin: 0, color: "#5E665E", fontSize: 12, lineHeight: 1.5 }}>{story.summary}</Text>
    </>
  );

  if (horizontal) {
    return (
      <Row style={{ marginBottom: 14, padding: 14, backgroundColor: "#FFFFFF", border: "1px solid #DDE6D9" }}>
        {story.imageUrl && (
          <Column width={130} style={{ paddingRight: 14, verticalAlign: "top" }}>
            <Img src={story.imageUrl} alt={story.imageAlt ?? story.title} width="116" style={{ display: "block", width: 116, height: 96, objectFit: "cover" }} />
          </Column>
        )}
        <Column style={{ verticalAlign: "top" }}>{storyContent}</Column>
      </Row>
    );
  }

  return (
    <Section style={{ padding: "12px", backgroundColor: "#FFFFFF", border: "1px solid #DDE6D9" }}>
      {story.imageUrl && (
        <Img src={story.imageUrl} alt={story.imageAlt ?? story.title} width="240" style={{ display: "block", width: "100%", height: 120, marginBottom: 11, objectFit: "cover" }} />
      )}
      {storyContent}
    </Section>
  );
}

export default function WellnessJournal({
  journalTitle = wellnessJournalSample.journalTitle,
  heroImageUrl = wellnessJournalSample.heroImageUrl,
  heroTitle = wellnessJournalSample.heroTitle,
  heroSummary = wellnessJournalSample.heroSummary,
  ctaLabel = wellnessJournalSample.ctaLabel,
  ctaUrl = wellnessJournalSample.ctaUrl,
  cards = wellnessJournalSample.cards,
  hexSwatches = wellnessJournalSample.hexSwatches,
  preferencesUrl = wellnessJournalSample.preferencesUrl,
  viewInBrowserUrl = wellnessJournalSample.viewInBrowserUrl,
  unsubscribeUrl = wellnessJournalSample.unsubscribeUrl,
}: WellnessJournalProps) {
  const pairedCards = cards.slice(0, 2);
  const horizontalCards = cards.slice(2);

  return (
    <HealthEmailFrame
      previewText={`${journalTitle}: ${heroTitle}`}
      footerLinks={{ preferencesUrl, viewInBrowserUrl, unsubscribeUrl }}
      backgroundColor="#EEF3EC"
    >
      <Section className="health-mobile-gutter" style={{ padding: "21px 28px", backgroundColor: "#2F5233" }}>
        <Text style={{ margin: 0, color: "#DDE8D8", fontSize: 10, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase" }}>
          Good Morning Indian
        </Text>
        <Heading as="h1" style={{ margin: "8px 0 0", color: "#FFFFFF", fontFamily: serif, fontSize: 27, lineHeight: 1.15 }}>
          {journalTitle}
        </Heading>
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "24px 28px 26px", backgroundColor: "#EEF3EC" }}>
        <Section style={{ overflow: "hidden", backgroundColor: "#FFFFFF", border: "1px solid #D7E1D3" }}>
          <Img src={heroImageUrl} alt="Soft morning light over a green landscape" width="584" style={{ display: "block", width: "100%", height: 235, objectFit: "cover" }} />
          <Section style={{ padding: "18px 20px 20px" }}>
            <Text style={{ margin: "0 0 7px", color: "#52734F", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
              The monthly ritual
            </Text>
            <Heading as="h2" style={{ margin: "0 0 8px", color: "#27362A", fontFamily: serif, fontSize: 24, lineHeight: 1.2 }}>
              {heroTitle}
            </Heading>
            <Text style={{ margin: 0, color: "#5E665E", fontSize: 13, lineHeight: 1.6 }}>{heroSummary}</Text>
          </Section>
        </Section>
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "0 28px 8px", backgroundColor: "#EEF3EC" }}>
        <Heading as="h2" style={{ margin: "0 0 13px", color: "#2F5233", fontFamily: serif, fontSize: 21 }}>
          From the journal
        </Heading>
        {pairedCards.length > 0 && (
          <Row>
            {pairedCards.map((story) => (
              <Column key={story.id} className="health-mobile-column" style={{ width: `${100 / pairedCards.length}%`, paddingRight: 10, verticalAlign: "top" }}>
                <StoryCard story={story} />
              </Column>
            ))}
          </Row>
        )}
        {horizontalCards.length > 0 && (
          <Section style={{ paddingTop: 14 }}>
            {horizontalCards.map((story) => <StoryCard key={story.id} story={story} horizontal />)}
          </Section>
        )}
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "20px 28px 24px", backgroundColor: "#EEF3EC" }}>
        <Row>
          <Column>
            <Text style={{ margin: "0 0 10px", color: "#667B63", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
              This month’s palette
            </Text>
            <Row>
              {hexSwatches.map((swatch) => (
                <Column key={swatch} style={{ width: `${100 / Math.max(hexSwatches.length, 1)}%`, paddingRight: 6 }}>
                  <Section style={{ height: 24, backgroundColor: swatch, border: "1px solid #D7E1D3" }} />
                  <Text style={{ margin: "4px 0 0", color: "#647064", fontSize: 9 }}>{swatch}</Text>
                </Column>
              ))}
            </Row>
          </Column>
          <Column align="right" style={{ verticalAlign: "bottom" }}>
            <Button href={ctaUrl} style={{ display: "inline-block", padding: "12px 17px", backgroundColor: "#2F5233", borderRadius: 4, color: "#FFFFFF", fontSize: 12, fontWeight: 700, textDecoration: "none" }}>
              {ctaLabel}
            </Button>
          </Column>
        </Row>
        <Hr style={{ margin: "20px 0 0", borderColor: "#D4DFD0" }} />
      </Section>
    </HealthEmailFrame>
  );
}
