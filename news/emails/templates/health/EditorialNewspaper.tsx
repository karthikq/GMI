import {
  Column,
  Heading,
  Hr,
  Img,
  Link,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { editorialNewspaperSample } from "../../fixtures/healthEditions";
import HealthEmailFrame from "../../components/HealthEmailFrame";
import type { EditorialNewspaperProps, EditionStory } from "../../types/healthEditions";

const serif = "Georgia, 'Times New Roman', serif";

function Story({ story }: { story: EditionStory }) {
  return (
    <Section style={{ padding: "0 0 16px" }}>
      <Text style={{ margin: "0 0 5px", color: "#8B5D3A", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>
        {story.tag} · {story.readTime}
      </Text>
      <Heading as="h3" style={{ margin: "0 0 5px", color: "#25211D", fontFamily: serif, fontSize: 19, lineHeight: 1.25 }}>
        <Link href={story.url} style={{ color: "inherit", textDecoration: "none" }}>{story.title}</Link>
      </Heading>
      <Text style={{ margin: 0, color: "#615B53", fontSize: 13, lineHeight: 1.55 }}>{story.summary}</Text>
    </Section>
  );
}

export default function EditorialNewspaper({
  issueNumber = editorialNewspaperSample.issueNumber,
  dateLabel = editorialNewspaperSample.dateLabel,
  headline = editorialNewspaperSample.headline,
  leadImageUrl = editorialNewspaperSample.leadImageUrl,
  wellnessTips = editorialNewspaperSample.wellnessTips,
  herbalSidebarTitle = editorialNewspaperSample.herbalSidebarTitle,
  herbalSidebarCopy = editorialNewspaperSample.herbalSidebarCopy,
  recipes = editorialNewspaperSample.recipes,
  preferencesUrl = editorialNewspaperSample.preferencesUrl,
  viewInBrowserUrl = editorialNewspaperSample.viewInBrowserUrl,
  unsubscribeUrl = editorialNewspaperSample.unsubscribeUrl,
}: EditorialNewspaperProps) {
  return (
    <HealthEmailFrame
      previewText={`${headline} — Health & Wellness, issue ${issueNumber}`}
      footerLinks={{ preferencesUrl, viewInBrowserUrl, unsubscribeUrl }}
      backgroundColor="#F3EFEA"
    >
      <Section className="health-mobile-gutter" style={{ padding: "22px 28px 20px", backgroundColor: "#FAF6EE" }}>
        <Row>
          <Column>
            <Text style={{ margin: 0, color: "#776E63", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>
              No. {issueNumber}
            </Text>
          </Column>
          <Column align="right">
            <Text style={{ margin: 0, color: "#776E63", fontSize: 10 }}>{dateLabel}</Text>
          </Column>
        </Row>
        <Hr style={{ margin: "15px 0", borderColor: "#D9D0C2" }} />
        <Heading as="h1" style={{ margin: 0, color: "#28231D", fontFamily: serif, fontSize: 30, lineHeight: 1.08, letterSpacing: "-0.04em" }}>
          Good Morning Indian
        </Heading>
        <Text style={{ margin: "6px 0 18px", color: "#8B5D3A", fontSize: 10, fontWeight: 700, letterSpacing: "0.13em", textTransform: "uppercase" }}>
          The Health & Wellness Edition
        </Text>
        <Img src={leadImageUrl} alt="A quiet moment of reflection in soft morning light" width="584" style={{ display: "block", width: "100%", height: "auto", maxHeight: 300, objectFit: "cover" }} />
        <Heading as="h2" style={{ margin: "19px 0 0", color: "#28231D", fontFamily: serif, fontSize: 27, lineHeight: 1.18 }}>
          {headline}
        </Heading>
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "24px 28px 8px", backgroundColor: "#FFFFFF" }}>
        <Row>
          <Column className="health-mobile-column" style={{ width: "58%", paddingRight: 20, verticalAlign: "top" }}>
            <Text style={{ margin: "0 0 15px", color: "#8B5D3A", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
              Wellbeing, in practice
            </Text>
            {wellnessTips.map((story) => <Story key={story.id} story={story} />)}
          </Column>
          <Column className="health-mobile-column" style={{ width: "42%", padding: "16px", verticalAlign: "top", backgroundColor: "#F5EFE3", border: "1px solid #E8DDCA" }}>
            <Text style={{ margin: "0 0 10px", color: "#8B5D3A", fontSize: 10, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>
              From the kitchen
            </Text>
            <Heading as="h3" style={{ margin: "0 0 9px", color: "#28231D", fontFamily: serif, fontSize: 20, lineHeight: 1.25 }}>
              {herbalSidebarTitle}
            </Heading>
            <Text style={{ margin: 0, color: "#615B53", fontSize: 13, lineHeight: 1.6 }}>
              {herbalSidebarCopy}
            </Text>
          </Column>
        </Row>
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "20px 28px 24px", backgroundColor: "#FAF6EE" }}>
        <Hr style={{ margin: "0 0 17px", borderColor: "#D9D0C2" }} />
        <Heading as="h2" style={{ margin: "0 0 14px", color: "#28231D", fontFamily: serif, fontSize: 22 }}>
          From the recipe notebook
        </Heading>
        <Row>
          {recipes.map((recipe) => (
            <Column key={recipe.id} className="health-mobile-column" style={{ width: `${100 / Math.max(recipes.length, 1)}%`, paddingRight: 14, verticalAlign: "top" }}>
              {recipe.imageUrl && (
                <Img src={recipe.imageUrl} alt={recipe.imageAlt ?? recipe.title} width="260" style={{ display: "block", width: "100%", height: 112, objectFit: "cover", marginBottom: 10 }} />
              )}
              <Text style={{ margin: "0 0 5px", color: "#8B5D3A", fontSize: 10, fontWeight: 700, textTransform: "uppercase" }}>
                {recipe.tag} · {recipe.readTime}
              </Text>
              <Text style={{ margin: "0 0 5px", color: "#28231D", fontFamily: serif, fontSize: 16, lineHeight: 1.3 }}>
                <Link href={recipe.url} style={{ color: "inherit", textDecoration: "none" }}>{recipe.title}</Link>
              </Text>
              <Text style={{ margin: 0, color: "#615B53", fontSize: 12, lineHeight: 1.5 }}>{recipe.summary}</Text>
            </Column>
          ))}
        </Row>
      </Section>
    </HealthEmailFrame>
  );
}
