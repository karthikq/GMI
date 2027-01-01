import {
  Column,
  Heading,
  Img,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { lifestyleHabitsSample } from "../../fixtures/healthEditions";
import HealthEmailFrame from "../../components/HealthEmailFrame";
import type { LifestyleHabitsProps } from "../../types/healthEditions";

const serif = "Georgia, 'Times New Roman', serif";

export default function LifestyleHabits({
  tagline = lifestyleHabitsSample.tagline,
  habits = lifestyleHabitsSample.habits,
  quote,
  noteToSelf,
  galleryImages = lifestyleHabitsSample.galleryImages,
  preferencesUrl = lifestyleHabitsSample.preferencesUrl,
  viewInBrowserUrl = lifestyleHabitsSample.viewInBrowserUrl,
  unsubscribeUrl = lifestyleHabitsSample.unsubscribeUrl,
}: LifestyleHabitsProps) {
  return (
    <HealthEmailFrame
      previewText={tagline}
      footerLinks={{ preferencesUrl, viewInBrowserUrl, unsubscribeUrl }}
      backgroundColor="#F5F3EE"
    >
      <Section className="health-mobile-gutter" style={{ padding: "29px 30px 24px", backgroundColor: "#F5F3EE" }}>
        <Text style={{ margin: "0 0 10px", color: "#66766A", fontSize: 10, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase" }}>
          Good Morning Indian · Health & Wellness
        </Text>
        <Heading as="h1" style={{ margin: "0 0 9px", color: "#252923", fontFamily: serif, fontSize: 34, lineHeight: 1.08, letterSpacing: "-0.03em" }}>
          The Everyday Edit
        </Heading>
        <Text style={{ margin: 0, color: "#5E665F", fontSize: 14, lineHeight: 1.55 }}>{tagline}</Text>
      </Section>
      <Section className="health-mobile-gutter" style={{ padding: "25px 30px 26px", backgroundColor: "#FFFFFF" }}>
        <Text style={{ margin: "0 0 15px", color: "#6A786B", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
          A few things to try
        </Text>
        {habits.map((habit, index) => (
          <Row key={`${habit.label}-${index}`} style={{ marginBottom: index < habits.length - 1 ? 14 : 0 }}>
            <Column width={48} style={{ verticalAlign: "top" }}>
              <Text style={{ width: 34, height: 34, margin: 0, borderRadius: "50%", backgroundColor: "#DCE2DC", color: "#415447", textAlign: "center", fontFamily: serif, fontSize: 17, lineHeight: "34px" }}>
                {habit.icon}
              </Text>
            </Column>
            <Column style={{ verticalAlign: "top" }}>
              <Text style={{ margin: "1px 0 3px", color: "#292E29", fontSize: 14, fontWeight: 700 }}>{habit.label}</Text>
              <Text style={{ margin: 0, color: "#626860", fontSize: 13, lineHeight: 1.5 }}>{habit.desc}</Text>
            </Column>
          </Row>
        ))}
      </Section>
      {quote && (
        <Section className="health-mobile-gutter" style={{ padding: "0 30px 22px", backgroundColor: "#FFFFFF" }}>
          <Section style={{ padding: "20px 22px", backgroundColor: "#DCE2DC", borderLeft: "4px solid #849887" }}>
            <Text style={{ margin: 0, color: "#35453A", fontFamily: serif, fontSize: 19, lineHeight: 1.45 }}>{quote}</Text>
          </Section>
        </Section>
      )}
      {noteToSelf && (
        <Section className="health-mobile-gutter" style={{ padding: "0 30px 25px", backgroundColor: "#FFFFFF" }}>
          <Section style={{ padding: "17px 20px", backgroundColor: "#F7F5EF", border: "1px solid #E6E2D8" }}>
            <Text style={{ margin: "0 0 7px", color: "#778477", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
              Note to self
            </Text>
            <Text style={{ margin: 0, color: "#3E443E", fontFamily: serif, fontSize: 16, lineHeight: 1.5 }}>{noteToSelf}</Text>
          </Section>
        </Section>
      )}
      <Section className="health-mobile-gutter" style={{ padding: "0 30px 30px", backgroundColor: "#FFFFFF" }}>
        <Text style={{ margin: "0 0 12px", color: "#6A786B", fontSize: 10, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}>
          Small scenes, worth keeping
        </Text>
        <Row>
          {galleryImages.map((photo) => (
            <Column key={photo.url} className="health-mobile-column" style={{ width: `${100 / Math.max(galleryImages.length, 1)}%`, paddingRight: 8 }}>
              <Img src={photo.url} alt={photo.alt} width="180" style={{ display: "block", width: "100%", height: 108, objectFit: "cover", borderRadius: 6 }} />
            </Column>
          ))}
        </Row>
      </Section>
    </HealthEmailFrame>
  );
}
