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
import type { ReactNode } from "react";
import type { FooterLinks } from "../types/healthEditions";

export default function HealthEmailFrame({
  children,
  previewText,
  footerLinks,
  backgroundColor,
}: {
  children: ReactNode;
  previewText: string;
  footerLinks: FooterLinks;
  backgroundColor: string;
}) {
  return (
    <Html lang="en">
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style>{`
          @media only screen and (max-width: 620px) {
            .health-email-body { padding: 12px 0 !important; }
            .health-email-container { width: 100% !important; max-width: 100% !important; }
            .health-email-container table,
            .health-email-container img { max-width: 100% !important; box-sizing: border-box !important; }
            .health-email-container img { height: auto !important; }
            .health-mobile-gutter { padding-left: 18px !important; padding-right: 18px !important; }
            .health-mobile-column { display: block !important; width: 100% !important; max-width: 100% !important; }
            .health-mobile-tile { min-height: 0 !important; }
          }
        `}</style>
      </Head>
      <Preview>{previewText}</Preview>
      <Body
        className="health-email-body"
        style={{
          margin: 0,
          padding: "32px 12px",
          backgroundColor,
          color: "#242421",
          fontFamily: "Arial, Helvetica, sans-serif",
        }}
      >
        <Container
          className="health-email-container"
          width="100%"
          style={{
            maxWidth: 640,
            margin: "0 auto",
            overflow: "hidden",
            backgroundColor: "#FFFFFF",
            border: "1px solid #E5E2DA",
          }}
        >
          {children}
          <Hr style={{ margin: 0, borderColor: "#E6E2D9" }} />
          <Section className="health-mobile-gutter" style={{ padding: "18px 28px 24px" }}>
            <Text style={{ margin: "0 0 10px", color: "#77746E", fontSize: 10, lineHeight: 1.5 }}>
              Good Morning Indian shares general wellness information for editorial and educational purposes only. It is not medical advice and is not a substitute for care from a qualified health professional.
            </Text>
            <Text style={{ margin: 0, color: "#625F59", fontSize: 11, lineHeight: 1.8 }}>
              <Link href={footerLinks.preferencesUrl} style={{ color: "inherit", textDecoration: "underline" }}>
                Preferences
              </Link>
              {" · "}
              <Link href={footerLinks.viewInBrowserUrl} style={{ color: "inherit", textDecoration: "underline" }}>
                View in browser
              </Link>
              {" · "}
              <Link href={footerLinks.unsubscribeUrl} style={{ color: "inherit", textDecoration: "underline" }}>
                Unsubscribe
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
