let scriptPromise: Promise<void> | null = null;

export function loadAdsenseScript(clientId: string): Promise<void> {
  if (scriptPromise) return scriptPromise;
  if (typeof document === "undefined") {
    return Promise.reject(new Error("AdSense can only load in a browser."));
  }

  scriptPromise = new Promise((resolve, reject) => {
    let script = document.getElementById("gmi-adsense") as HTMLScriptElement | null;
    if (script?.dataset.loaded === "true") {
      resolve();
      return;
    }
    if (script?.dataset.failed === "true") {
      reject(new Error("The AdSense script previously failed to load."));
      return;
    }

    if (!script) {
      script = document.createElement("script");
      script.id = "gmi-adsense";
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(clientId)}`;
    }

    script.addEventListener(
      "load",
      () => {
        script!.dataset.loaded = "true";
        resolve();
      },
      { once: true },
    );
    script.addEventListener(
      "error",
      () => {
        script!.dataset.failed = "true";
        reject(new Error("The AdSense script could not be loaded."));
      },
      { once: true },
    );
    if (!script.isConnected) document.head.appendChild(script);
  });

  return scriptPromise;
}
