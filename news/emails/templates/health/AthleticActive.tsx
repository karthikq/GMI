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
import { athleticActiveSample } from "../../fixtures/healthEditions";
import HealthEmailFrame from "../../components/HealthEmailFrame";
import type { AthleticActiveProps, EditionStory } from "../../types/healthEditions";

const sections: {
  key: keyof AthleticActiveProps["blocks"];
  number: string;
  reverse: boolean;
}[] = [
  { key: "getOutAndMove", number: "01", reverse: false },
  { key: "flexibleAndFunctional", number: "02", reverse: true },
  { key: "teamworkAndCommunity", number: "03", reverse: false },
];

const storyCopy = (story: EditionStory) => (
  <>
    <Text style={{ margin: "0 0 8px", color: "#B48400", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
      {story.tag} · {story.readTime}
    </Text>
    <Heading as="h2" style={{ margin: "0 0 8px", color: "#181818", fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 22, lineHeight: 1.2 }}>
      <Link href={story.url} style={{ color: "inherit", textDecoration: "none" }}>{story.title}</Link>
    </Heading>
    <Text style={{ margin: 0, color: "#53514D", fontSize: 13, lineHeight: 1.55 }}>{story.summary}</Text>
  </>
);

export default function AthleticActive({
  logoUrl = athleticActiveSample.logoUrl,
  tagline = athleticActiveSample.tagline,
  ctaLabel = athleticActiveSample.ctaLabel,
  ctaUrl = athleticActiveSample.ctaUrl,
  blocks = athleticActiveSample.blocks,
  socialLinks = athleticActiveSample.socialLinks,
  preferencesUrl = athleticActiveSample.preferencesUrl,
  viewInBrowserUrl = athleticActiveSample.viewInBrowserUrl,
  unsubscribeUrl = athleticActiveSample.unsubscribeUrl,
}: AthleticActiveProps) {
  return (
    <HealthEmailFrame
      previewText={`Get moving: ${tagline}`}
      footerLinks={{ preferencesUrl, viewInBrowserUrl, unsubscribeUrl }}
      backgroundColor="#181818"
    >
      <Section className="health-mobile-gutter" style={{ padding: "23px 28px 26px", backgroundColor: "#181818", borderBottom: "5px solid #F4B400" }}>
        <Row>
          <Column width={58} style={{ verticalAlign: "middle" }}>
            <Img src={logoUrl} alt="Good Morning Indian" width="46" height="46" style={{ display: "block", width: 46, height: 46, borderRadius: "50%", objectFit: "cover" }} />
          </Column>
          <Column style={{ verticalAlign: "middle" }}>
            <Text style={{ margin: 0, color: "#F4B400", fontSize: 10, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase" }}>
              Good Morning Indian · Active living
            </Text>
            <Heading as="h1" style={{ margin: "7px 0 5px", color: "#FFFFFF", fontFamily: "Arial, Helvetica, sans-serif", fontSize: 29, lineHeight: 1.05, fontWeight: 800, letterSpacing: "-0.03em" }}>
              FIND YOUR PACE.
            </Heading>
            <Text style={{ margin: 0, color: "#D0CEC8", fontSize: 13, lineHeight: 1.5 }}>{tagline}</Text>
          </Column>
        </Row>
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "21px 28px 22px", backgroundColor: "#FFFFFF" }}>
        {sections.map((section, index) => {
          const story = blocks[section.key];
          const imageColumn = (
            <Column key="image" className="health-mobile-column" style={{ width: "44%", verticalAlign: "middle" }}>
              {story.imageUrl ? (
                <Img src={story.imageUrl} alt={story.imageAlt ?? story.title} width="240" style={{ display: "block", width: "100%", height: 150, objectFit: "cover", borderRadius: 5 }} />
              ) : (
                <Section style={{ height: 150, backgroundColor: "#E9E6DE" }} />
              )}
            </Column>
          );
          const copyColumn = (
            <Column key="copy" className="health-mobile-column" style={{ width: "56%", padding: section.reverse ? "0 0 0 18px" : "0 18px 0 0", verticalAlign: "middle" }}>
              <Text style={{ margin: "0 0 7px", color: "#B48400", fontSize: 10, fontWeight: 800, letterSpacing: "0.15em" }}>
                {section.number}
              </Text>
              {storyCopy(story)}
            </Column>
          );
          return (
            <Section key={section.key} style={{ padding: "5px 0" }}>
              <Row>{section.reverse ? [copyColumn, imageColumn] : [imageColumn, copyColumn]}</Row>
              {index < sections.length - 1 && <Hr style={{ margin: "19px 0 14px", borderTop: "2px dashed #E2D6B6", borderBottom: 0 }} />}
            </Section>
          );
        })}
        <Section style={{ padding: "19px 0 3px", textAlign: "center" }}>
          <Button href={ctaUrl} style={{ display: "inline-block", padding: "13px 22px", backgroundColor: "#F4B400", borderRadius: 4, color: "#181818", fontSize: 13, fontWeight: 800, textDecoration: "none" }}>
            {ctaLabel}
          </Button>
        </Section>
        {socialLinks.length > 0 && (
          <Row style={{ marginTop: 20 }}>
            {socialLinks.map((social, index) => (
              <Column key={social.label} align={index === 1 ? "center" : index === 2 ? "right" : "left"}>
                <Link href={social.url} style={{ color: "#69665F", fontSize: 11, textDecoration: "none" }}>{social.label}</Link>
              </Column>
            ))}
          </Row>
        )}
      </Section>
    </HealthEmailFrame>
  );
}
