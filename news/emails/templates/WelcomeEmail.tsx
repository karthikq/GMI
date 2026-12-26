import { Button, Column, Heading, Row, Section, Text } from "@react-email/components";
import EmailLayout from "../components/EmailLayout";

const steps = [
  {
    title: "Explore today's top stories",
    description: "Get caught up with the essential daily dispatches.",
  },
  {
    title: "Customize your desks",
    description: "Follow specific beats: Business, Tech, Culture, and World.",
  },
  {
    title: "Manage your notifications",
    description: "Choose your preferred briefing times and digests.",
  },
];

export type WelcomeEmailProps = {
  name: string;
  siteUrl: string;
  preferencesUrl: string;
  viewInBrowserUrl: string;
  unsubscribeUrl: string;
};

const previewSiteUrl = "https://goodmorningindian.com";
const previewProps: WelcomeEmailProps = {
  name: "Qwaszx",
  siteUrl: `${previewSiteUrl}/`,
  preferencesUrl: `${previewSiteUrl}/profile?view=reader`,
  viewInBrowserUrl: `${previewSiteUrl}/`,
  unsubscribeUrl: `${previewSiteUrl}/newsletters`,
};

export default function WelcomeEmail({
  name = previewProps.name,
  siteUrl = previewProps.siteUrl,
  preferencesUrl = previewProps.preferencesUrl,
  viewInBrowserUrl = previewProps.viewInBrowserUrl,
  unsubscribeUrl = previewProps.unsubscribeUrl,
}: WelcomeEmailProps) {
  const greetingName = name.trim() || "Qwaszx";

  return (
    <EmailLayout
      preferencesUrl={preferencesUrl}
      viewInBrowserUrl={viewInBrowserUrl}
      unsubscribeUrl={unsubscribeUrl}
    >
      <Section style={{ padding: "10px 40px 28px" }}>
        <Heading as="h1" style={{ margin: "0 0 16px", fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 34, lineHeight: 1.15, fontWeight: 700, color: "#111111" }}>
          Welcome, {greetingName}
        </Heading>
        <Text style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "#3F3B36" }}>
          Thanks for joining Good Morning Indian. Your account is ready — dive into today&apos;s edition, follow the desks you care about, and save the stories that matter to you.
        </Text>
      </Section>
      <Section style={{ padding: "0 40px 30px" }}>
        <Section style={{ padding: "24px 26px", backgroundColor: "#FAF8F5", border: "1px solid #EAE5DC", borderRadius: 8 }}>
          <Text style={{ margin: "0 0 16px", fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "#B36A66" }}>
            Start Here
          </Text>
          <Button href={siteUrl} style={{ marginBottom: 24, padding: "12px 24px", borderRadius: 6, backgroundColor: "#B4231F", color: "#FFFFFF", textDecoration: "none", fontSize: 14, fontWeight: 600 }}>
            Read Today&apos;s Edition →
          </Button>
          {steps.map((step, index) => (
            <Row key={step.title} style={{ marginBottom: index < steps.length - 1 ? 16 : 0 }}>
              <Column width={32} style={{ verticalAlign: "top" }}>
                <Text style={{ width: 22, height: 22, margin: 0, borderRadius: "50%", backgroundColor: "#EAE5DC", color: "#5A554E", textAlign: "center", fontSize: 12, fontWeight: 600, lineHeight: "22px" }}>
                  {index + 1}
                </Text>
              </Column>
              <Column style={{ verticalAlign: "top" }}>
                <Text style={{ margin: "0 0 2px", color: "#181818", fontSize: 14, fontWeight: 700 }}>
                  {index + 1}. {step.title}
                </Text>
                <Text style={{ margin: 0, color: "#5C5750", fontSize: 13, lineHeight: 1.45 }}>
                  {step.description}
                </Text>
              </Column>
            </Row>
          ))}
        </Section>
      </Section>
    </EmailLayout>
  );
}
