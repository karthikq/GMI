import { jsonLdScript } from "@/lib/seo";

// Renders a JSON-LD block in the server HTML. Serialisation escapes "<" so
// article text can never break out of the script tag.
export default function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonLdScript(data) }}
    />
  );
}
