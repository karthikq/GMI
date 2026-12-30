"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

type InstallContextValue = {
  installed: boolean;
  promptAvailable: boolean;
  install: () => Promise<boolean>;
};

const InstallContext = createContext<InstallContextValue | null>(null);

function isInstalled() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function subscribeInstalled(callback: () => void) {
  window.addEventListener("appinstalled", callback);
  const displayMode = window.matchMedia("(display-mode: standalone)");
  displayMode.addEventListener("change", callback);
  return () => {
    window.removeEventListener("appinstalled", callback);
    displayMode.removeEventListener("change", callback);
  };
}

export function InstallAppProvider({ children }: { children: React.ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<InstallPromptEvent | null>(null);
  const [acceptedInstall, setAcceptedInstall] = useState(false);
  const installed = useSyncExternalStore(subscribeInstalled, isInstalled, () => false) || acceptedInstall;

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as InstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    const prompt = deferredPrompt;
    setDeferredPrompt(null);
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === "accepted") setAcceptedInstall(true);
    return choice.outcome === "accepted";
  };

  return (
    <InstallContext.Provider
      value={{ installed, promptAvailable: Boolean(deferredPrompt), install }}
    >
      {children}
    </InstallContext.Provider>
  );
}

function InstallIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 16v4h14v-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function InstallAppButton({ variant = "footer" }: { variant?: "menu" | "footer" }) {
  const context = useContext(InstallContext);
  const [showHelp, setShowHelp] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!showHelp) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowHelp(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showHelp]);

  if (!context) throw new Error("InstallAppButton must be rendered inside InstallAppProvider.");

  const activate = async () => {
    setError("");
    if (!context.promptAvailable) {
      setShowHelp(true);
      return;
    }
    try {
      const accepted = await context.install();
      if (!accepted) setShowHelp(true);
    } catch {
      setError("The install prompt could not be opened. Try your browser’s install option.");
      setShowHelp(true);
    }
  };

  return (
    <>
      <button
        type="button"
        className={variant === "menu" ? "account-item install-app-menu-item" : "install-app-footer-button"}
        role={variant === "menu" ? "menuitem" : undefined}
        onClick={() => void activate()}
        disabled={context.installed}
      >
        <InstallIcon className={variant === "menu" ? "account-item-icon" : undefined} />
        <span className={variant === "menu" ? "account-item-label" : undefined}>
          {context.installed ? "App installed" : "Install app"}
        </span>
      </button>
      {showHelp && (
        <div className="install-app-backdrop" onClick={() => setShowHelp(false)}>
          <section
            className="install-app-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-app-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button type="button" className="install-app-close" onClick={() => setShowHelp(false)} aria-label="Close install instructions">
              ×
            </button>
            <h2 id="install-app-title">Install Good Morning Indian</h2>
            {error && <p role="alert">{error}</p>}
            <p>Choose your browser’s install option to add the app to your device:</p>
            <ul>
              <li><strong>iPhone or iPad (Safari):</strong> tap Share, then Add to Home Screen.</li>
              <li><strong>Android (Chrome):</strong> tap ⋮, then Install app or Add to Home screen.</li>
              <li><strong>Desktop (Chrome or Edge):</strong> use the install icon in the address bar, or open the browser menu and choose Install.</li>
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
