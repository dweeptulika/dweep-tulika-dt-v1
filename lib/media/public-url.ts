import "server-only";

const LEGACY_SUPABASE_ORIGIN = "https://zyqociykjtqgzzokpeck.supabase.co";
const LEGACY_STORAGE_PREFIX = "/storage/v1/object/public/news-media/";
const DEFAULT_R2_PUBLIC_BASE_URL = "https://media.dweeptulika.in";

/**
 * Rewrites only this newsroom's public Supabase Storage URLs to the
 * matching object key on R2. It never changes database records or unrelated
 * external image URLs.
 */
export function rewriteSupabaseStorageUrl(value: string | null | undefined): string | null {
  if (!value) return value ?? null;

  try {
    const source = new URL(value);
    if (source.origin !== LEGACY_SUPABASE_ORIGIN) return value;
    if (!source.pathname.startsWith(LEGACY_STORAGE_PREFIX)) return value;

    const objectKey = source.pathname.slice(LEGACY_STORAGE_PREFIX.length);
    if (!objectKey || objectKey.startsWith("/") || objectKey.split("/").some((part) => part === "." || part === "..")) {
      return value;
    }

    const base = (process.env.R2_PUBLIC_BASE_URL || DEFAULT_R2_PUBLIC_BASE_URL).replace(/\/+$/, "");
    return base + "/" + objectKey + source.search + source.hash;
  } catch {
    return value;
  }
}

/**
 * Rewrites embedded image/link URLs in stored article HTML without modifying
 * markup, captions, or URLs hosted by other providers.
 */
export function rewriteSupabaseStorageUrlsInHtml(html: string): string {
  if (!html || !html.includes(LEGACY_SUPABASE_ORIGIN)) return html;

  return html.replace(/https?:\/\/[^\s"'<>]+/g, (candidate) => {
    const trailing = candidate.match(/[),.;]+$/)?.[0] || "";
    const url = trailing ? candidate.slice(0, -trailing.length) : candidate;
    return (rewriteSupabaseStorageUrl(url) || url) + trailing;
  });
}
