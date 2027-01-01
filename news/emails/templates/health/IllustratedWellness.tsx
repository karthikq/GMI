import {
  Column,
  Heading,
  Img,
  Link,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { illustratedWellnessSample } from "../../fixtures/healthEditions";
import HealthEmailFrame from "../../components/HealthEmailFrame";
import type { EditionStory, IllustratedWellnessProps } from "../../types/healthEditions";

const serif = "Georgia, 'Times New Roman', serif";
const tileColors = ["#FCE8E5", "#E4F0E7", "#FFF2CF", "#EEE8F6"];

const tileData = (props: Pick<
  IllustratedWellnessProps,
  "reflections" | "habitsAndTips" | "bookRecs" | "seasonalActivities"
>) => [
  { label: "A moment to reflect", stories: props.reflections },
  { label: "Habits & helpful ideas", stories: props.habitsAndTips },
  { label: "On the reading pile", stories: props.bookRecs },
  { label: "Seasonal togetherness", stories: props.seasonalActivities },
];

function StoryText({ story }: { story: EditionStory }) {
  return (
    <Section style={{ paddingTop: 8 }}>
      <Text style={{ margin: "0 0 4px", color: "#6C6967", fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
        {story.tag} · {story.readTime}
      </Text>
      <Text style={{ margin: "0 0 5px", color: "#292626", fontFamily: serif, fontSize: 16, fontWeight: 700, lineHeight: 1.25 }}>
        <Link href={story.url} style={{ color: "inherit", textDecoration: "none" }}>{story.title}</Link>
      </Text>
      <Text style={{ margin: 0, color: "#595654", fontSize: 12, lineHeight: 1.5 }}>{story.summary}</Text>
    </Section>
  );
}

export default function IllustratedWellness({
  monthLabel = illustratedWellnessSample.monthLabel,
  editionSubtitle = illustratedWellnessSample.editionSubtitle,
  badgeCount = illustratedWellnessSample.badgeCount,
  reflections = illustratedWellnessSample.reflections,
  habitsAndTips = illustratedWellnessSample.habitsAndTips,
  bookRecs = illustratedWellnessSample.bookRecs,
  seasonalActivities = illustratedWellnessSample.seasonalActivities,
  quoteOfMonth,
  socialLinks = illustratedWellnessSample.socialLinks,
  preferencesUrl = illustratedWellnessSample.preferencesUrl,
  viewInBrowserUrl = illustratedWellnessSample.viewInBrowserUrl,
  unsubscribeUrl = illustratedWellnessSample.unsubscribeUrl,
}: IllustratedWellnessProps) {
  const props = {
    reflections,
    habitsAndTips,
    bookRecs,
    seasonalActivities,
  };
  const tiles = tileData(props);
  const tileRows = [tiles.slice(0, 2), tiles.slice(2, 4)];

  return (
    <HealthEmailFrame
      previewText={`${monthLabel}: ${editionSubtitle}`}
      footerLinks={{ preferencesUrl, viewInBrowserUrl, unsubscribeUrl }}
      backgroundColor="#FDF6F4"
    >
      <Section className="health-mobile-gutter" style={{ padding: "28px 28px 22px", backgroundColor: "#FDF6F4" }}>
        <Row>
          <Column>
            <Text style={{ margin: 0, color: "#8A5D6C", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
              Good Morning Indian · Wellness together
            </Text>
          </Column>
          <Column align="right">
            <Text style={{ display: "inline-block", margin: 0, padding: "6px 10px", borderRadius: 20, backgroundColor: "#F4DCE5", color: "#6E4053", fontSize: 10, fontWeight: 700 }}>
              {badgeCount} ideas
            </Text>
          </Column>
        </Row>
        <Heading as="h1" style={{ margin: "17px 0 5px", color: "#30282B", fontFamily: serif, fontSize: 31, lineHeight: 1.1 }}>
          The Wellbeing Postcard
        </Heading>
        <Text style={{ margin: 0, color: "#70666A", fontSize: 13, lineHeight: 1.5 }}>
          {monthLabel} · {editionSubtitle}
        </Text>
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "12px 20px 22px", backgroundColor: "#FFFFFF" }}>
        {tileRows.map((row, rowIndex) => (
          <Row key={`tile-row-${rowIndex}`}>
            {row.map((tile, columnIndex) => {
              const index = rowIndex * 2 + columnIndex;
              return (
                <Column key={tile.label} className="health-mobile-column" style={{ width: "50%", padding: "8px", verticalAlign: "top" }}>
                  {tile.stories[0] && (
                    <Section className="health-mobile-tile" style={{ minHeight: 200, padding: "16px", backgroundColor: tileColors[index], borderRadius: 10 }}>
                      <Text style={{ margin: 0, color: "#655B60", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                        {tile.label}
                      </Text>
                      {tile.stories.map((story) => (
                        <Section key={story.id}>
                          {story.imageUrl && (
                            <Img src={story.imageUrl} alt={story.imageAlt ?? story.title} width="250" style={{ display: "block", width: "100%", height: 96, marginTop: 10, objectFit: "cover", borderRadius: 6 }} />
                          )}
                          <StoryText story={story} />
                        </Section>
                      ))}
                    </Section>
                  )}
                </Column>
              );
            })}
          </Row>
        ))}
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "0 28px 25px", backgroundColor: "#FFFFFF" }}>
        {quoteOfMonth && (
          <Section style={{ padding: "21px 22px", backgroundColor: "#E4F0E7", borderRadius: 10, textAlign: "center" }}>
            <Text style={{ margin: "0 0 8px", color: "#52705C", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
              Quote of the month
            </Text>
            <Text style={{ margin: 0, color: "#304538", fontFamily: serif, fontSize: 20, lineHeight: 1.4 }}>
              {quoteOfMonth}
            </Text>
          </Section>
        )}
        {socialLinks.length > 0 && (
          <Row style={{ marginTop: 18 }}>
            {socialLinks.map((social, index) => (
              <Column key={social.label} align={index === 1 ? "center" : index === 2 ? "right" : "left"}>
                <Link href={social.url} style={{ color: "#765966", fontSize: 11, fontWeight: 700, textDecoration: "none" }}>
                  {social.label}
                </Link>
              </Column>
            ))}
          </Row>
        )}
      </Section>
    </HealthEmailFrame>
  );
}
