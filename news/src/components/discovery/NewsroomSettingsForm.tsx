"use client";

import { useState, useTransition } from "react";
import { saveNewsroomConfiguration } from "@/app/actions";
import type { NewsroomSettings } from "@/lib/discovery";

export default function NewsroomSettingsForm({ initial }: { initial: NewsroomSettings }) {
  const [settings, setSettings] = useState(initial);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  const setNumber = (path: "thresholds" | "priorityWeights" | "notifications", key: string, value: number) => {
    setSettings((current) => ({ ...current, [path]: { ...current[path], [key]: value } }));
  };

  const save = () => {
    setMessage("");
    startTransition(async () => {
      const result = await saveNewsroomConfiguration(settings);
      setMessage("error" in result ? result.error : "Newsroom settings saved.");
    });
  };

  return (
    <div className="newsroom-settings">
      <section className="compose">
        <p className="kicker">Discovery systems</p>
        <h2>Monitoring features</h2>
        <div className="newsroom-setting-toggles">
          {([
            ["radarEnabled", "Breaking News Radar"],
            ["trendingEnabled", "Trending Topics"],
            ["clusteringEnabled", "Automatic story clustering"],
            ["aiDraftGenerationEnabled", "AI-assisted draft generation"],
          ] as const).map(([key, label]) => (
            <label className="source-toggle" key={key}>
              <input
                type="checkbox"
                checked={settings[key]}
                onChange={(event) => setSettings((current) => ({ ...current, [key]: event.target.checked }))}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="compose">
        <p className="kicker">Priority model</p>
        <h2>Priority thresholds</h2>
        <p>Priority is a monitoring aid only; an editor must verify and explicitly confirm breaking coverage.</p>
        <div className="source-fields newsroom-numeric-grid">
          {([
            ["critical", "Critical score"],
            ["high", "High score"],
            ["medium", "Medium score"],
          ] as const).map(([key, label]) => (
            <label className="cms-field" key={key}>
              <span>{label}</span>
              <input
                type="number"
                min={0}
                max={100}
                value={settings.thresholds[key]}
                onChange={(event) => setNumber("thresholds", key, Number(event.target.value))}
              />
            </label>
          ))}
          <label className="cms-field">
            <span>Story similarity threshold (0.45–0.95)</span>
            <input
              type="number"
              min={0.45}
              max={0.95}
              step={0.01}
              value={settings.similarityThreshold}
              onChange={(event) => setSettings((current) => ({ ...current, similarityThreshold: Number(event.target.value) }))}
            />
          </label>
        </div>
        <h3>Priority factor weights</h3>
        <div className="source-fields newsroom-numeric-grid">
          {Object.entries(settings.priorityWeights).map(([key, value]) => (
            <label className="cms-field" key={key}>
              <span>{key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)}</span>
              <input
                type="number"
                min={0}
                max={100}
                value={value}
                onChange={(event) => setNumber("priorityWeights", key, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
        <p className="compose-hint">Source credibility scores and official-announcement flags are managed alongside each feed in Source Management.</p>
      </section>

      <section className="compose">
        <p className="kicker">Newsroom notifications</p>
        <h2>Editor alert preferences</h2>
        <label className="source-toggle">
          <input
            type="checkbox"
            checked={settings.notifications.enabled}
            onChange={(event) => setSettings((current) => ({
              ...current,
              notifications: { ...current.notifications, enabled: event.target.checked },
            }))}
          />
          <span>Notify newsroom users only (never public subscribers)</span>
        </label>
        <div className="source-fields newsroom-numeric-grid">
          <label className="cms-field">
            <span>Alert cooldown (minutes)</span>
            <input
              type="number"
              min={5}
              max={1440}
              value={settings.notifications.cooldownMinutes}
              onChange={(event) => setNumber("notifications", "cooldownMinutes", Number(event.target.value))}
            />
          </label>
          <label className="cms-field">
            <span>Repeated source failures before alert</span>
            <input
              type="number"
              min={2}
              max={20}
              value={settings.notifications.sourceFailureThreshold}
              onChange={(event) => setNumber("notifications", "sourceFailureThreshold", Number(event.target.value))}
            />
          </label>
        </div>
      </section>

      {message && <p className={message.includes("saved") ? "form-note ok" : "form-note error"} role="status">{message}</p>}
      <button type="button" className="button" onClick={save} disabled={pending}>
        {pending ? "Saving…" : "Save newsroom settings"}
      </button>
    </div>
  );
}
