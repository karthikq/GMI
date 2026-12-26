import {
  Body,
  Container,
  Head,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

const sans = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export default function EmailLayout({
  children,
  preferencesUrl,
  viewInBrowserUrl,
  unsubscribeUrl,
}: {
  children: React.ReactNode;
  preferencesUrl: string;
  viewInBrowserUrl: string;
  unsubscribeUrl: string;
}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </Head>
      <Preview>Welcome to Good Morning Indian.</Preview>
      <Body style={{ margin: 0, padding: "40px 16px", backgroundColor: "#FAF8F5", color: "#181818", fontFamily: sans }}>
        <Container
          width="100%"
          style={{
            maxWidth: 600,
            backgroundColor: "#FFFFFF",
            border: "1px solid #EAE5DC",
            borderRadius: 10,
            overflow: "hidden",
          }}
        >
          <Section style={{ padding: "36px 40px 22px" }}>
            <Text style={{ margin: 0, fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 21, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#111111" }}>
              Good Morning Indian
            </Text>
            <Text style={{ margin: "10px 0 0", fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "#A82420" }}>
              World &middot; Business &middot; Culture &mdash; Reported with Care
            </Text>
            <Hr style={{ margin: "22px 0 0", borderColor: "#EFECE6" }} />
          </Section>
          {children}
          <Section style={{ padding: "0 40px 28px" }}>
            <Text style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "#3F3B36" }}>
              See you in the morning briefing,<br />
              The Good Morning Indian team
            </Text>
          </Section>
          <Hr style={{ margin: 0, borderColor: "#EFECE6" }} />
          <Section style={{ padding: "18px 40px 32px" }}>
            <Text style={{ margin: "0 0 8px", fontSize: 12, lineHeight: 1.6, color: "#6E685F" }}>
              <Link href={preferencesUrl} style={{ color: "#6E685F", textDecoration: "none" }}>Preferences</Link>
              {" · "}
              <Link href={viewInBrowserUrl} style={{ color: "#6E685F", textDecoration: "none" }}>View in browser</Link>
              {" · "}
              <Link href={unsubscribeUrl} style={{ color: "#6E685F", textDecoration: "none" }}>Unsubscribe</Link>
            </Text>
            <Text style={{ margin: 0, fontSize: 11, lineHeight: 1.6, color: "#8A8379" }}>
              You are receiving this email because you signed up for Good Morning Indian.
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
