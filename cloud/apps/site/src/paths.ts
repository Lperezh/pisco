// SPDX-License-Identifier: GPL-2.0-or-later
export const immutable = "public, max-age=31536000, immutable";
export const shortLived = "no-cache";

export type Target =
  | { readonly kind: "bucket"; readonly key: string; readonly cacheControl: string }
  | { readonly kind: "redirect"; readonly location: string }
  | { readonly kind: "home" }
  | { readonly kind: "catalogue" }
  | { readonly kind: "assets" }
  | { readonly kind: "missing" };

export const bucketRoots: ReadonlyArray<string> = ["images", "files", "play", "media", "catalogue", "measured"];

export const cataloguePageKey = "catalogue/index.html";
export const catalogueIndexKey = "catalogue/index.json";
const segment = /^[A-Za-z0-9][A-Za-z0-9._~+-]*$/;
const sha256 = /^[0-9a-f]{64}$/;

export const isImmutableKey = (key: string): boolean => {
  const parts = key.split("/");
  const [root, , , blobs, algorithm, digest = ""] = parts;

  if (root === "files") {
    return parts.length === 3 && parts[1] === "sha256" && sha256.test(parts[2] ?? "");
  }

  return root === "images" && parts.length === 6 && blobs === "blobs" && algorithm === "sha256" && sha256.test(digest);
};

export const isServableKey = (key: string): boolean => {
  const parts = key.split("/");

  return parts.length >= 2 && bucketRoots.includes(parts[0] ?? "") && parts.every((part) => segment.test(part));
};

export const targetOf = (pathname: string): Target => {
  const parts = pathname.split("/").slice(1);

  if (pathname === "/") {
    return { kind: "home" };
  }

  if (pathname === "/catalogue/") {
    return { kind: "catalogue" };
  }

  if (!bucketRoots.includes(parts[0] ?? "")) {
    return { kind: "assets" };
  }

  if (pathname === "/catalogue" || (parts[0] === "play" && parts.length === 2 && segment.test(parts[1] ?? ""))) {
    return { kind: "redirect", location: `${pathname}/` };
  }

  const named =
    parts[0] === "play" && parts.length === 3 && parts[2] === "" ? [...parts.slice(0, 2), "index.html"] : parts;

  const key = named.join("/");

  if (!isServableKey(key)) {
    return { kind: "missing" };
  }

  return { kind: "bucket", key, cacheControl: isImmutableKey(key) ? immutable : shortLived };
};

export const compressedKey = (key: string): string => `gzip/${key}`;
