"use client";

import { useState, type FormEvent } from "react";
import {
  AD_PLACEMENTS,
  AD_PLACEMENT_LABELS,
  type AdsConfig,
} from "@/lib/adConfig";

export default function AdsManagementForm({ initial }: { initial: AdsConfig }) {
  const [config, setConfig] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function updatePlacement(
    placement: (typeof AD_PLACEMENTS)[number],
    patch: Partial<AdsConfig["placements"][typeof placement]>,
  ) {
    setConfig((current) => ({
      ...current,
      placements: {
        ...current.placements,
        [placement]: { ...current.placements[placement], ...patch },
      },
    }));
  }

  function updateStoryInterstitial(
    patch: Partial<AdsConfig["webStoryInterstitial"]>,
  ) {
    setConfig((current) => ({
      ...current,
      webStoryInterstitial: {
        ...current.webStoryInterstitial,
        ...patch,
      },
    }));
  }

  function updatePublisherId(clientId: string) {
    setConfig((current) => ({
      ...current,
      clientId,
      webStoryInterstitial: {
        ...current.webStoryInterstitial,
        adClient: clientId,
      },
    }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/admin/ads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const result = (await response.json()) as
        | { config: AdsConfig }
        | { error: string };
      if (!response.ok || !("config" in result)) {
        throw new Error("error" in result ? result.error : "Could not save ad settings.");
      }
      setConfig(result.config);
      setMessage("Advertisement settings saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save ad settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="ads-admin-form" onSubmit={save}>
      <section className="pp-section" aria-labelledby="ads-global">
        <h2 id="ads-global">Global settings</h2>
        <label className="pp-check">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(event) => setConfig({ ...config, enabled: event.target.checked })}
          />
          Enable advertisements site-wide
        </label>
        <label className="ads-admin-field">
          <span>AdSense publisher ID</span>
          <input
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste your AdSense publisher ID"
            value={config.clientId}
            onChange={(event) => updatePublisherId(event.target.value.trim())}
            maxLength={24}
          />
          <small>Use the actual ca-pub ID shown in your AdSense account. No ID is generated.</small>
        </label>
        <label className="pp-check">
          <input
            type="checkbox"
            checked={config.testMode}
            onChange={(event) => setConfig({ ...config, testMode: event.target.checked })}
          />
          Test mode (prevents real ad requests)
        </label>
        <label className="pp-check">
          <input
            type="checkbox"
            checked={config.requireCertifiedCmp}
            onChange={(event) =>
              setConfig({ ...config, requireCertifiedCmp: event.target.checked })
            }
          />
          Require a Google-certified CMP and valid IAB TCF consent
        </label>
        <p className="form-note">
          The deployment environment must also set NEXT_PUBLIC_ADSENSE_ENABLED=true before live
          ads can load. Test mode is on by default. Keep CMP enforcement enabled for regions where
          Google requires a certified CMP.
        </p>
      </section>

      <section className="pp-section" aria-labelledby="ads-subscriptions">
        <h2 id="ads-subscriptions">Subscription-based settings</h2>
        <label className="pp-check">
          <input
            type="checkbox"
            checked={config.subscriptions.anonymous}
            onChange={(event) =>
              setConfig({
                ...config,
                subscriptions: { ...config.subscriptions, anonymous: event.target.checked },
              })
            }
          />
          Show ads to anonymous readers
        </label>
        <label className="pp-check">
          <input
            type="checkbox"
            checked={config.subscriptions.free}
            onChange={(event) =>
              setConfig({
                ...config,
                subscriptions: { ...config.subscriptions, free: event.target.checked },
              })
            }
          />
          Show ads to Free subscribers
        </label>
        <p className="form-note">
          Premium and Premium Plus accounts are always ad-free, based on the verified subscription
          entitlement. These plans cannot be enabled here.
        </p>
      </section>

      <section className="pp-section" aria-labelledby="ads-placements">
        <h2 id="ads-placements">Placements</h2>
        <fieldset className="ads-placement" aria-labelledby="ads-story-interstitial">
          <legend id="ads-story-interstitial">Web Story interstitial</legend>
          <label className="pp-check">
            <input
              type="checkbox"
              checked={config.webStoryInterstitial.enabled}
              onChange={(event) =>
                updateStoryInterstitial({ enabled: event.target.checked })
              }
            />
            Enable interstitials for eligible Web Story readers
          </label>
          <label className="ads-admin-field">
            <span>AdSense publisher ID</span>
            <input
              type="text"
              value={config.webStoryInterstitial.adClient}
              readOnly
              aria-describedby="ads-story-client-note"
            />
            <small id="ads-story-client-note">
              Uses the publisher ID from Global settings.
            </small>
          </label>
          <label className="ads-admin-field">
            <span>Google AdSense slot ID</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={config.webStoryInterstitial.adSlot}
              onChange={(event) =>
                updateStoryInterstitial({ adSlot: event.target.value })
              }
              placeholder="e.g. 1234567890"
              maxLength={20}
            />
          </label>
          <div className="ads-visibility">
            <label className="ads-admin-field">
              <span>Insert after every N content slides</span>
              <input
                type="number"
                min={1}
                max={1000}
                step={1}
                value={config.webStoryInterstitial.frequency}
                onChange={(event) =>
                  updateStoryInterstitial({ frequency: Number(event.target.value) })
                }
              />
            </label>
            <label className="ads-admin-field">
              <span>Minimum content slides</span>
              <input
                type="number"
                min={1}
                max={1000}
                step={1}
                value={config.webStoryInterstitial.minContentSlides}
                onChange={(event) =>
                  updateStoryInterstitial({ minContentSlides: Number(event.target.value) })
                }
              />
            </label>
          </div>
          <p className="form-note">
            Premium and Premium Plus readers, and all editor previews, never receive story ads.
            The interstitial appears only after enough content slides and never as the final slide.
          </p>
        </fieldset>
        <div className="ads-placement-list">
          {AD_PLACEMENTS.map((placement) => {
            const slot = config.placements[placement];
            return (
              <fieldset className="ads-placement" key={placement}>
                <legend>{AD_PLACEMENT_LABELS[placement]}</legend>
                <label className="pp-check">
                  <input
                    type="checkbox"
                    checked={slot.enabled}
                    onChange={(event) =>
                      updatePlacement(placement, { enabled: event.target.checked })
                    }
                  />
                  Enable this placement
                </label>
                <label className="ads-admin-field">
                  <span>Google AdSense slot ID</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={slot.slotId}
                    onChange={(event) => updatePlacement(placement, { slotId: event.target.value })}
                    placeholder="e.g. 1234567890"
                    maxLength={20}
                  />
                </label>
                <div className="ads-visibility">
                  <label className="pp-check">
                    <input
                      type="checkbox"
                      checked={slot.desktopVisible}
                      onChange={(event) =>
                        updatePlacement(placement, { desktopVisible: event.target.checked })
                      }
                    />
                    Desktop
                  </label>
                  <label className="pp-check">
                    <input
                      type="checkbox"
                      checked={slot.mobileVisible}
                      onChange={(event) =>
                        updatePlacement(placement, { mobileVisible: event.target.checked })
                      }
                    />
                    Mobile
                  </label>
                </div>
                <div className="ads-preview" aria-label={`${AD_PLACEMENT_LABELS[placement]} mock preview`}>
                  <span>Advertisements</span>
                  <strong>Mock advertisement preview</strong>
                  <small>No ad request or click tracking</small>
                </div>
              </fieldset>
            );
          })}
        </div>
      </section>

      <footer className="ads-admin-footer">
        <button type="submit" className="button" disabled={saving}>
          {saving ? "Saving…" : "Save advertisement settings"}
        </button>
        <p className="side-note">
          Last updated (UTC):{" "}
          {config.updatedAt
            ? new Intl.DateTimeFormat("en-GB", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "UTC",
              }).format(new Date(config.updatedAt))
            : "Never"}
        </p>
        {message && <p className="form-note ok" role="status">{message}</p>}
        {error && <p className="form-note error" role="alert">{error}</p>}
      </footer>
    </form>
  );
}
