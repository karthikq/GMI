import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/States";
import {
  AudioConfigForm,
  CollectionManager,
  FeatureToggle,
} from "@/components/admin/PremiumPlusControls";
import { getSessionUser } from "@/lib/auth";
import { getAudioConfig } from "@/lib/audio/config";
import { getPremiumPlusFlags } from "@/lib/featureFlags";
import { adminArchiveCollections } from "@/lib/archives";
import { fetchPremiumPlusMetrics } from "@/lib/premiumPlusAdmin";
import { FEATURE_LABELS, TOGGLEABLE_FEATURES } from "@/lib/entitlements";

export const metadata: Metadata = { title: "Premium Plus admin", robots: { index: false } };

const usd = (value: number) =>
  value < 0.01 && value > 0 ? `<$0.01` : `$${value.toFixed(2)}`;

async function Content() {
  const user = await getSessionUser();
  if (user?.role !== "admin") redirect("/");

  const [metrics, flags, audioConfig, collections] = await Promise.all([
    fetchPremiumPlusMetrics(),
    getPremiumPlusFlags(),
    getAudioConfig(),
    adminArchiveCollections(),
  ]);

  return (
    <>
      <header className="page-head">
        <h1>Premium Plus</h1>
        <p>Subscription tier status, feature switches, audio pipeline and archive collections.</p>
        <p>
          <Link href="/admin" className="more">
            ← Subscriber admin
          </Link>
        </p>
      </header>

      <section className="pp-section" aria-labelledby="pp-metrics">
        <h2 id="pp-metrics">At a glance</h2>
        <dl className="pp-metrics">
          <div>
            <dt>Premium Plus subscribers</dt>
            <dd>{metrics.premiumPlusSubscribers}</dd>
          </div>
          <div>
            <dt>Active subscriptions</dt>
            <dd>{metrics.activePremiumPlusSubscriptions}</dd>
          </div>
          <div>
            <dt>Premium subscribers</dt>
            <dd>{metrics.premiumSubscribers}</dd>
          </div>
          <div>
            <dt>Deep-dive reports</dt>
            <dd>{metrics.deepDiveReports}</dd>
          </div>
          <div>
            <dt>Audio narrations ready</dt>
            <dd>{metrics.audioReady}</dd>
          </div>
          <div>
            <dt>Audio queued / processing</dt>
            <dd>{metrics.audioPending}</dd>
          </div>
          <div>
            <dt>Audio failures</dt>
            <dd>{metrics.audioFailed}</dd>
          </div>
          <div>
            <dt>Audio cost this month</dt>
            <dd>{usd(metrics.audioCostUsdThisMonth)}</dd>
          </div>
          <div>
            <dt>Audio cost total</dt>
            <dd>{usd(metrics.audioCostUsdTotal)}</dd>
          </div>
          <div>
            <dt>Characters narrated this month</dt>
            <dd>{metrics.audioCharsThisMonth.toLocaleString("en-IN")}</dd>
          </div>
          <div>
            <dt>Archive collections</dt>
            <dd>{metrics.archiveCollections}</dd>
          </div>
          <div>
            <dt>Early-access stories live</dt>
            <dd>{metrics.earlyAccessActive}</dd>
          </div>
          <div>
            <dt>Scheduled releases</dt>
            <dd>{metrics.releasesPending}</dd>
          </div>
          <div>
            <dt>Scheduled stories</dt>
            <dd>{metrics.scheduledStories}</dd>
          </div>
          <div>
            <dt>Listens (all time)</dt>
            <dd>{metrics.listensTotal}</dd>
          </div>
          <div>
            <dt>Listens (7 days)</dt>
            <dd>{metrics.listensLast7d}</dd>
          </div>
        </dl>
      </section>

      <section className="pp-section" aria-labelledby="pp-features">
        <h2 id="pp-features">Feature switches</h2>
        <p className="pp-note">
          Disabling a feature removes access everywhere it is enforced — reads, APIs and audio
          playback included. Content itself is untouched.
        </p>
        <div className="pp-toggles">
          {TOGGLEABLE_FEATURES.map((feature) => (
            <FeatureToggle
              key={feature}
              feature={feature}
              label={FEATURE_LABELS[feature]}
              enabled={flags[feature]}
            />
          ))}
        </div>
      </section>

      <section className="pp-section" aria-labelledby="pp-audio">
        <h2 id="pp-audio">Article audio</h2>
        <AudioConfigForm config={audioConfig} />
      </section>

      <section className="pp-section" aria-labelledby="pp-collections">
        <h2 id="pp-collections">Archive collections</h2>
        <CollectionManager collections={collections} />
      </section>
    </>
  );
}

export default function PremiumPlusAdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
