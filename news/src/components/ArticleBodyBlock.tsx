import DataVisualizationRenderer from "@/components/DataVisualizationRenderer";
import { extractVizConfig } from "@/lib/dataviz";
import { sanitizeArticleHtml } from "@/lib/sanitizeArticleHtml";

// Re-sanitize stored content at the rendering boundary as a defense in depth.
export default function ArticleBodyBlock({
  html,
  imageAlt,
}: {
  html: string;
  imageAlt?: string;
}) {
  const config = extractVizConfig(html);
  if (config) return <DataVisualizationRenderer config={config} />;
  return (
    <div
      dangerouslySetInnerHTML={{
        __html: sanitizeArticleHtml(html, imageAlt),
      }}
    />
  );
}
