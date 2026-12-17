"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updateAiGenerationSettings } from "@/app/actions";
import type { AiModel } from "@/lib/ai";

function modelLabel(model: AiModel) {
  const context = model.contextLength ? ` · ${Math.round(model.contextLength / 1000)}k ctx` : "";
  const structured = model.supportsJsonSchema ? " · JSON schema" : "";
  return `${model.name}${context}${structured}`;
}

export default function AiModelPicker({
  models,
  current,
  fallbackModels,
  automaticFallback,
  maxAttempts,
  requestTimeoutMs,
  dailyGenerationLimit,
  maxOutputTokens,
  modelsError,
}: {
  models: AiModel[];
  current: string;
  fallbackModels: string[];
  automaticFallback: boolean;
  maxAttempts: number;
  requestTimeoutMs: number;
  dailyGenerationLimit: number;
  maxOutputTokens: number;
  modelsError: string;
}) {
  const router = useRouter();
  const [model, setModel] = useState(models.some((item) => item.id === current) ? current : models[0]?.id ?? current);
  const [fallbacks, setFallbacks] = useState(fallbackModels.filter((item) => item !== current));
  const [automatic, setAutomatic] = useState(automaticFallback);
  const [attempts, setAttempts] = useState(maxAttempts);
  const [timeoutSeconds, setTimeoutSeconds] = useState(Math.round(requestTimeoutMs / 1000));
  const [dailyLimit, setDailyLimit] = useState(dailyGenerationLimit);
  const [outputTokens, setOutputTokens] = useState(maxOutputTokens);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = () => {
    setNote("");
    setFailed(false);
    startTransition(async () => {
      const result = await updateAiGenerationSettings({
        model,
        fallbackModels: fallbacks,
        automaticFallback: automatic,
        maxAttempts: Number(attempts),
        requestTimeoutMs: Number(timeoutSeconds) * 1000,
        dailyGenerationLimit: Number(dailyLimit),
        maxOutputTokens: Number(outputTokens),
      });
      if ("error" in result) {
        setFailed(true);
        setNote(result.error);
      } else {
        setNote("AI generation settings saved.");
        router.refresh();
      }
    });
  };

  return (
    <div className="source-fields">
      {modelsError ? (
        <p className="form-note error" role="status">{modelsError}</p>
      ) : (
        <>
          <label className="cms-field small">
            <span>Primary free model</span>
            <select
              value={model}
              disabled={pending || !models.length}
              onChange={(event) => {
                const next = event.target.value;
                setModel(next);
                setFallbacks((current) => current.filter((id) => id !== next));
              }}
            >
              {models.map((item) => <option key={item.id} value={item.id}>{modelLabel(item)}</option>)}
            </select>
          </label>
          <label className="cms-field small">
            <span>Fallback free models</span>
            <select
              multiple
              value={fallbacks}
              disabled={pending || !models.length}
              onChange={(event) => setFallbacks(Array.from(event.currentTarget.selectedOptions, (option) => option.value))}
            >
              {models.filter((item) => item.id !== model).map((item) => (
                <option key={item.id} value={item.id}>{modelLabel(item)}</option>
              ))}
            </select>
          </label>
          <label className="ai-setting-check">
            <input type="checkbox" checked={automatic} disabled={pending} onChange={(event) => setAutomatic(event.target.checked)} />
            Automatically use verified free models if configured fallbacks fail
          </label>
          <div className="ai-option-grid">
            <label><span>Max attempts (1–3)</span><input type="number" min="1" max="3" value={attempts} disabled={pending} onChange={(event) => setAttempts(Number(event.target.value))} /></label>
            <label><span>Request timeout (seconds)</span><input type="number" min="10" max="150" value={timeoutSeconds} disabled={pending} onChange={(event) => setTimeoutSeconds(Number(event.target.value))} /></label>
            <label><span>Daily generation limit</span><input type="number" min="1" max="500" value={dailyLimit} disabled={pending} onChange={(event) => setDailyLimit(Number(event.target.value))} /></label>
            <label><span>Maximum output tokens</span><input type="number" min="500" max="6000" step="100" value={outputTokens} disabled={pending} onChange={(event) => setOutputTokens(Number(event.target.value))} /></label>
          </div>
          <p className="compose-hint">
            Every listed model must report zero pricing for all inference fields. Up to three attempts are charged against the shared daily quota.
          </p>
          <div className="source-form-actions">
            <button type="button" className="button" onClick={save} disabled={pending || !models.length}>
              {pending ? "Saving…" : "Save AI settings"}
            </button>
          </div>
        </>
      )}
      {note && <p className={failed ? "form-note error" : "form-note ok"} role="status">{note}</p>}
    </div>
  );
}
