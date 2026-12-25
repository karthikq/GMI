import sanitizeHtml from "sanitize-html";
import { ALLOWED_EMBED_HOSTNAMES } from "./embed.ts";

const options: sanitizeHtml.IOptions = {
  allowedTags: [
    "a", "b", "blockquote", "br", "caption", "code", "dd", "del", "div", "dl", "dt",
    "em", "figcaption", "figure", "h2", "h3", "h4", "hr", "i", "iframe", "img",
    "li", "ol", "p", "pre", "s", "small", "span", "strong", "sub", "sup", "table",
    "tbody", "td", "th", "thead", "tr", "u", "ul",
  ],
  allowedAttributes: {
    "*": ["class", "data-dataviz-config", "data-align", "style"],
    a: ["href", "name", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    iframe: ["src", "title", "width", "height", "loading", "allow", "allowfullscreen", "sandbox", "referrerpolicy"],
    td: ["colspan", "rowspan"],
    th: ["colspan", "rowspan", "scope"],
  },
  allowedIframeHostnames: [...ALLOWED_EMBED_HOSTNAMES],
  allowedSchemes: ["https", "http", "mailto", "tel"],
  allowedSchemesByTag: {
    img: ["https", "http"],
    iframe: ["https"],
  },
  allowedSchemesAppliedToAttributes: ["href", "src"],
  allowedStyles: {
    "*": {
      "text-align": [/^(left|right|center|justify)$/],
      "font-weight": [/^(normal|bold|[1-9]00)$/],
      "font-style": [/^(normal|italic|oblique)$/],
      "text-decoration": [/^(none|underline|line-through)$/],
      width: [/^\d+(?:\.\d+)?(?:px|%)$/],
      "max-width": [/^\d+(?:\.\d+)?(?:px|%)$/],
      height: [/^\d+(?:\.\d+)?(?:px|%)$/],
      "margin-left": [/^\d+(?:\.\d+)?(?:px|%)$/],
      "margin-right": [/^\d+(?:\.\d+)?(?:px|%)$/],
      float: [/^(left|right)$/],
    },
  },
  transformTags: {
    a: (_tagName, attributes) => {
      let external = false;
      try {
        const url = new URL(attributes.href ?? "", "https://goodmorningindian.com");
        external =
          (url.protocol === "http:" || url.protocol === "https:") &&
          url.hostname.replace(/^www\./, "") !== "goodmorningindian.com";
      } catch {
        external = false;
      }
      return {
        tagName: "a",
        attribs: {
          ...attributes,
          ...(external ? { target: "_blank" } : {}),
          rel: "noopener noreferrer",
        },
      };
    },
    iframe: (_tagName, attributes) => ({
      tagName: "iframe",
      attribs: {
        ...attributes,
        sandbox: "allow-scripts allow-presentation",
        referrerpolicy: "no-referrer",
        loading: "lazy",
      },
    }),
  },
};

export function sanitizeArticleHtml(
  html: string,
  fallbackImageAlt = "Article illustration",
): string {
  return sanitizeHtml(html, {
    ...options,
    transformTags: {
      ...options.transformTags,
      img: (_tagName, attributes) => {
        const validDimension = (value: string | undefined) =>
          Boolean(value && /^\d{1,5}$/.test(value) && Number(value) > 0);
        return {
          tagName: "img",
          attribs: {
            ...attributes,
            alt: attributes.alt?.trim() || fallbackImageAlt,
            width: validDimension(attributes.width) ? attributes.width : "1200",
            height: validDimension(attributes.height) ? attributes.height : "675",
          },
        };
      },
    },
  });
}
