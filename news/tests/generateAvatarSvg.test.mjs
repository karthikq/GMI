import assert from "node:assert/strict";
import test from "node:test";
import {
  AVATAR_STYLES,
  avatarStyleFromSeed,
  generateAvatarSvg,
  monogram,
} from "../src/lib/generateAvatarSvg.ts";

test("selects avatar style deterministically from seed bytes", () => {
  assert.equal(avatarStyleFromSeed("00"), "aurora");
  assert.equal(avatarStyleFromSeed("01"), "identicon");
  assert.equal(avatarStyleFromSeed("04"), "waveform");
  assert.equal(avatarStyleFromSeed("ff"), "aurora");
  assert.ok(AVATAR_STYLES.includes(avatarStyleFromSeed("abcd")));
});

test("generates crisp inline SVG for every avatar style", () => {
  for (const style of AVATAR_STYLES) {
    const svg = generateAvatarSvg({
      seed: "a".repeat(64),
      style,
      name: "Aarav Kumar",
      size: 96,
    });
    assert.match(svg, /^<svg /);
    assert.match(svg, /width="96"/);
    assert.match(svg, /viewBox="0 0 128 128"/);
  }
});

test("uses one or two letter monograms", () => {
  assert.equal(monogram("Aarav Kumar"), "AK");
  assert.equal(monogram("Priya"), "PR");
  assert.equal(monogram(""), "?");
});
