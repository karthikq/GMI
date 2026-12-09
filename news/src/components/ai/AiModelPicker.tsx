"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updateAiModel } from "@/app/actions";
import type { AiModel } from "@/lib/ai";

function modelLabel(model: AiModel) {
  if (model.id === "openrouter/free") return "Automatic free routing (recommended)";
  const context = model.contextLength ? ` · ${Math.round(model.contextLength / 1000)}k ctx` : "";
  return `${model.name}${context}`;
}

export default function AiModelPicker({
  models,
  current,
  modelsError,
}: {
  models: AiModel[];
  current: string;
  modelsError: string;
}) {
  const router = useRouter();
  const [model, setModel] = useState(current);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const listed = models.some((item) => item.id === model);

  const save = () => {
    setNote("");
    setFailed(false);
    startTransition(async () => {
      const result = await updateAiModel(model);
      if ("error" in result) {
        setFailed(true);
        setNote(result.error);
      } else {
        setNote(`Model set to ${model}.`);
      }
      router.refresh();
    });
  };

  return (
    <div className="source-fields">
      <label className="cms-field small">
        <span>Active model</span>
        <select value={model} disabled={pending || !models.length} onChange={(event) => setModel(event.target.value)}>
          {!listed && <option value={model}>{model} (not a verified free model)</option>}
          {models.map((item) => (
            <option key={item.id} value={item.id}>
              {modelLabel(item)}
            </option>
          ))}
        </select>
      </label>
      {modelsError ? (
        <p className="form-note error" role="status">
          {modelsError}
        </p>
      ) : (
        <p className="compose-hint">
          Only models OpenRouter reports as free for prompt and completion tokens are listed.
          Paid fallbacks are never used.
        </p>
      )}
      <div className="source-form-actions">
        <button
          type="button"
          className="button"
          onClick={save}
          disabled={pending || !models.length || model === current}
        >
          {pending ? "Saving…" : "Save model"}
        </button>
      </div>
      {note && (
        <p className={failed ? "form-note error" : "form-note ok"} role="status">
          {note}
        </p>
      )}
    </div>
  );
}
