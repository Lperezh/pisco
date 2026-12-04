// SPDX-License-Identifier: GPL-2.0-or-later
import { assert, describe, it } from "@effect/vitest";
import { acceptsGzip, rangeVerdict } from "../src/negotiate.ts";
import { targetOf } from "../src/paths.ts";

describe("what a request asks for", () => {
  it.each([
    ["gzip, deflate, br", true],
    ["br;q=1.0, gzip;q=0.8", true],
    ["gzip;q=0", false],
    ["identity", false],
    ["*", true],
    ["", false],
  ])("Accept-Encoding %j accepts gzip: %s", (header, expected) => {
    assert.strictEqual(acceptsGzip(header), expected);
  });

  it.each([
    ["bytes=0-99", { kind: "serve", offset: 0, length: 100 }],
    ["bytes=-100", { kind: "serve", offset: 900, length: 100 }],
    ["bytes=-5000", { kind: "serve", offset: 0, length: 1000 }],
    ["bytes=999-", { kind: "serve", offset: 999, length: 1 }],
    ["bytes=900-5000", { kind: "serve", offset: 900, length: 100 }],
    ["bytes=1000-", { kind: "refuse" }],
    ["bytes=-0", { kind: "refuse" }],
    ["bytes=5-1", { kind: "ignore" }],
    ["bytes=0-1,5-6", { kind: "ignore" }],
    ["items=0-1", { kind: "ignore" }],
  ] as const)("Range %j of 1000 bytes", (header, expected) => {
    assert.deepStrictEqual(rangeVerdict(header, 1000), expected);
  });

  it("maps paths to the bucket, a folder or the pages", () => {
    assert.deepStrictEqual(targetOf("/"), { kind: "home" });
    assert.deepStrictEqual(targetOf("/pisco.png"), { kind: "assets" });
    assert.deepStrictEqual(targetOf("/play/0.3.0/"), {
      kind: "bucket",
      key: "play/0.3.0/index.html",
      cacheControl: "no-cache",
    });
    assert.deepStrictEqual(targetOf(`/files/sha256/${"a".repeat(64)}`), {
      kind: "bucket",
      key: `files/sha256/${"a".repeat(64)}`,
      cacheControl: "public, max-age=31536000, immutable",
    });
    assert.deepStrictEqual(targetOf("/files/sha256/../x"), { kind: "missing" });
    assert.deepStrictEqual(targetOf("/catalogue/"), { kind: "catalogue" });
    assert.deepStrictEqual(targetOf("/catalogue"), { kind: "redirect", location: "/catalogue/" });
    assert.deepStrictEqual(targetOf("/catalogue/index.json"), {
      kind: "bucket",
      key: "catalogue/index.json",
      cacheControl: "no-cache",
    });
  });
});
