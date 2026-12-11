"use client";

import { useState } from "react";

type Props = {
  translationId: string;
  articleId: string;
  language: string;
  status: string;
  provider: string;
  updatedAt: string;
  original: { title: string; dek: string; lead: string; body: string[] };
  translated: {
    title: string;
    standfirst: string;
    lead: string;
    summary: string;
    content: unknown;
    seoTitle: string;
    seoDescription: string;
    imageAlt: string;
    imageCaption: string;
    pullQuote: string;
    poll: unknown;
    quiz: unknown;
    imageCaptions: unknown;
  };
};

async function post(body: Record<string, string>) {
  const response = await fetch("/api/admin/translations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Translation action failed.");
  window.location.reload();
}

export default function TranslationReviewRow(props: Props) {
  const [title, setTitle] = useState(props.translated.title);
  const [standfirst, setStandfirst] = useState(props.translated.standfirst);
  const [lead, setLead] = useState(props.translated.lead);
  const [summary, setSummary] = useState(props.translated.summary);
  const [content, setContent] = useState(JSON.stringify(props.translated.content ?? [], null, 2));
  const [seoTitle, setSeoTitle] = useState(props.translated.seoTitle);
  const [seoDescription, setSeoDescription] = useState(props.translated.seoDescription);
  const [imageAlt, setImageAlt] = useState(props.translated.imageAlt);
  const [imageCaption, setImageCaption] = useState(props.translated.imageCaption);
  const [pullQuote, setPullQuote] = useState(props.translated.pullQuote);
  const [poll, setPoll] = useState(JSON.stringify(props.translated.poll ?? null, null, 2));
  const [quiz, setQuiz] = useState(JSON.stringify(props.translated.quiz ?? null, null, 2));
  const [imageCaptions, setImageCaptions] = useState(JSON.stringify(props.translated.imageCaptions ?? null, null, 2));
  const [message, setMessage] = useState("");

  const run = async (action: string, extra: Record<string, string> = {}) => {
    try {
      await post({ action, translationId: props.translationId, ...extra });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Translation action failed.");
    }
  };

  const save = async () => {
    try {
      await post({
        action: "edit-translation",
        translationId: props.translationId,
        title,
        standfirst,
        lead,
        summary,
        content: JSON.stringify(JSON.parse(content)),
        seoTitle,
        seoDescription,
        imageAlt,
        imageCaption,
        pullQuote,
        poll: JSON.stringify(JSON.parse(poll)),
        quiz: JSON.stringify(JSON.parse(quiz)),
        imageCaptions: JSON.stringify(JSON.parse(imageCaptions)),
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Translation action failed.");
    }
  };

  return (
    <tr>
      <td>
        <details>
          <summary>{props.original.title || props.articleId}</summary>
          <div className="translation-compare">
            <section>
              <strong>Original (English)</strong>
              <h3>{props.original.title}</h3><p>{props.original.dek}</p><p>{props.original.lead}</p>
              <pre>{props.original.body.join("\n\n")}</pre>
            </section>
            <section>
              <strong>Translation ({props.language})</strong>
              <label>Headline<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
              <label>Standfirst<textarea value={standfirst} onChange={(event) => setStandfirst(event.target.value)} /></label>
              <label>Lead<textarea value={lead} onChange={(event) => setLead(event.target.value)} /></label>
              <label>Summary<textarea value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
              <label>Body / TipTap JSON<textarea rows={12} value={content} onChange={(event) => setContent(event.target.value)} /></label>
              <label>SEO title<input value={seoTitle} onChange={(event) => setSeoTitle(event.target.value)} /></label>
              <label>SEO description<textarea value={seoDescription} onChange={(event) => setSeoDescription(event.target.value)} /></label>
              <label>Image alt text<input value={imageAlt} onChange={(event) => setImageAlt(event.target.value)} /></label>
              <label>Image caption<textarea value={imageCaption} onChange={(event) => setImageCaption(event.target.value)} /></label>
              <label>Pull quote<textarea value={pullQuote} onChange={(event) => setPullQuote(event.target.value)} /></label>
              <label>Poll JSON<textarea rows={4} value={poll} onChange={(event) => setPoll(event.target.value)} /></label>
              <label>Quiz JSON<textarea rows={4} value={quiz} onChange={(event) => setQuiz(event.target.value)} /></label>
              <label>Image captions JSON<textarea rows={4} value={imageCaptions} onChange={(event) => setImageCaptions(event.target.value)} /></label>
            </section>
          </div>
        </details>
      </td>
      <td>{props.language}</td>
      <td>{props.status}</td>
      <td>{props.provider}</td>
      <td>{props.updatedAt}</td>
      <td className="translation-row-actions">
        {["translated", "awaiting_review", "reviewed"].includes(props.status) && (
          <button type="button" className="button outline" onClick={() => void save()}>Save edit</button>
        )}
        {["translated", "awaiting_review"].includes(props.status) && (
          <button type="button" className="button" onClick={() => void run("approve-translation")}>Approve</button>
        )}
        {props.status === "reviewed" && (
          <button type="button" className="button" onClick={() => void run("publish-translation")}>Publish</button>
        )}
        {props.status === "outdated" && (
          <button type="button" className="button outline" onClick={() => void post({
            articleId: props.articleId,
            language: props.language,
          }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Unable to regenerate."))}>
            Regenerate
          </button>
        )}
        {message && <span role="alert">{message}</span>}
      </td>
    </tr>
  );
}
