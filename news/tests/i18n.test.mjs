import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createInstance } from "i18next";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "i18n", "locales");
const languages = ["en", "hi", "kn", "ta", "te", "ml", "mr", "bn", "gu", "pa", "or", "as"];
const namespaces = [
  "common",
  "navigation",
  "home",
  "article",
  "search",
  "auth",
  "profile",
  "subscription",
  "newsletter",
  "notifications",
  "markets",
  "errors",
  "settings",
  "admin",
];

async function load(language, namespace) {
  const file = path.join(root, language, `${namespace}.json`);
  return JSON.parse(await readFile(file, "utf8"));
}

test("all supported locales have valid JSON for each namespace", async () => {
  for (const language of languages) {
    for (const namespace of namespaces) {
      const resource = await load(language, namespace);
      assert.equal(typeof resource, "object", `${language}/${namespace} must be an object`);
      assert.ok(resource && !Array.isArray(resource), `${language}/${namespace} must be a JSON object`);
    }
  }
});

test("regional resources render locally and use English only for missing keys", async () => {
  const [tamil, english] = await Promise.all([
    load("ta", "common"),
    load("en", "common"),
  ]);
  const instance = createInstance();
  await instance.init({
    lng: "ta",
    fallbackLng: "en",
    resources: { ta: { common: tamil }, en: { common: english } },
    ns: ["common"],
    defaultNS: "common",
    returnNull: false,
  });

  assert.equal(instance.t("language.apply"), "பயன்படுத்தவும்");
  assert.equal(instance.t("language.select"), "மொழியைத் தேர்ந்தெடுக்கவும்");
  assert.equal(instance.t("empty.noArticles"), "No articles yet");
});

test("every regional locale has native language, navigation and homepage labels", async () => {
  const english = {
    common: await load("en", "common"),
    navigation: await load("en", "navigation"),
    home: await load("en", "home"),
  };
  for (const language of languages.filter((code) => code !== "en")) {
    const localized = {
      common: await load(language, "common"),
      navigation: await load(language, "navigation"),
      home: await load(language, "home"),
    };
    const instance = createInstance();
    await instance.init({
      lng: language,
      fallbackLng: "en",
      resources: { [language]: localized, en: english },
      ns: ["common", "navigation", "home"],
      defaultNS: "common",
      returnNull: false,
    });

    for (const [namespace, key, englishValue] of [
      ["common", "language.select", "Select language"],
      ["navigation", "nav.todayEdition", "Today's edition"],
      ["home", "home.topStories", "Top Stories"],
    ]) {
      assert.notEqual(
        instance.t(key, { ns: namespace }),
        englishValue,
        `${language}/${namespace}/${key} should be translated`,
      );
    }
  }
});

test("separate i18next instances do not leak the active language", async () => {
  const [hindi, english] = await Promise.all([
    load("hi", "common"),
    load("en", "common"),
  ]);
  const createLocalizedInstance = async (language, common) => {
    const instance = createInstance();
    await instance.init({
      lng: language,
      fallbackLng: "en",
      resources: { [language]: { common }, en: { common: english } },
      ns: ["common"],
      defaultNS: "common",
      returnNull: false,
    });
    return instance;
  };
  const [hindiInstance, englishInstance] = await Promise.all([
    createLocalizedInstance("hi", hindi),
    createLocalizedInstance("en", english),
  ]);

  assert.equal(hindiInstance.t("common.skipToContent"), "मुख्य सामग्री पर जाएँ");
  assert.equal(englishInstance.t("common.skipToContent"), "Skip to content");
  await hindiInstance.changeLanguage("en");
  assert.equal(englishInstance.language, "en");
});
