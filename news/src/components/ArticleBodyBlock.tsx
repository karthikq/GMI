import DataVisualizationRenderer from "@/components/DataVisualizationRenderer";
import { extractVizConfig } from "@/lib/dataviz";

// Renders one stored body block. Plain blocks are trusted editor HTML; a
// data-dataviz figure is swapped for the real visualization so the stored
// markup never needs a client library — the config attribute is re-parsed
// and sanitized on every render. Malformed visualization blocks degrade to
// the figcaption fallback stored inside the figure.
export default function ArticleBodyBlock({ html }: { html: string }) {
  const config = extractVizConfig(html);
  if (config) return <DataVisualizationRenderer config={config} />;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
