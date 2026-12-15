import articles from "@/data/articles.json";
import pages from "@/data/pages.json";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { rewriteSupabaseStorageUrl, rewriteSupabaseStorageUrlsInHtml } from "@/lib/media/public-url";
import { isNeonContentDatabase, queryNeon } from "@/lib/backend/neon";

export type Article = typeof articles[number];
export type Page = typeof pages[number];

export const liveArticles = articles.filter((a) => a.status === "LIVE");

const CATEGORY_PATHS: Record<string, string> = {
  "andaman news": "andaman-nicobar",
  "andaman & nicobar": "andaman-nicobar",
  "andaman and nicobar": "andaman-nicobar",
  national: "national",
  "international news": "international-news",
  politics: "politics",
  crime: "crime",
  education: "education",
  editorial: "editorial",
  culture: "culture",
  business: "business",
  sports: "sports",
};

const CATEGORY_ALIASES: Record<string, string[]> = {
  "Andaman News": ["andaman news", "andaman", "andaman & nicobar", "andaman and nicobar", "islands", "local news", "local"],
  National: ["national", "national news", "india", "indian news"],
  "International News": ["international news", "international", "world news", "global news"],
  Politics: ["politics", "political", "political news"],
  Crime: ["crime", "crime news", "law and order", "police", "criminal justice"],
  Education: ["education", "education news", "schools", "school", "colleges", "college", "universities", "university"],
  Editorial: ["editorial", "opinion", "opinions", "edit", "column", "columns", "editorial news", "সম্পাদকীয়"],
  Culture: ["culture", "cultural", "arts", "art", "heritage", "culture & heritage", "cultural news"],
  Business: ["business", "business news", "economy", "economic", "commerce", "industry", "market", "markets"],
  Sports: ["sports", "sport", "sports news"],
};

const CANONICAL_CATEGORIES = Object.keys(CATEGORY_ALIASES);

export type PublishedStory = {
  source: "blogger" | "newsroom";
  id: string;
  title: string;
  slug: string;
  category: string;
  author: string;
  excerpt: string;
  bodyHtml: string;
  featuredImage: string | null;
  featuredImageAlt?: string | null;
  featuredImageCaption?: string | null;
  publishedAt: string;
  updatedAt: string;
  url: string;
  labels: string[];
  seoTitle?: string | null;
  metaDescription?: string | null;
  socialImage?: string | null;
};

type DbArticle = {
  id: string;
  title: string;
  slug: string;
  category: string;
  source?: "blogger" | "newsroom";
  legacy_id?: string | null;
  legacy_url?: string | null;
  public_path?: string | null;
  author: string;
  excerpt: string;
  body_html?: string | null;
  featured_image: string | null;
  featured_image_alt: string | null;
  featured_image_caption: string | null;
  published_at: string | Date;
  updated_at: string | Date;
  seo_title: string | null;
  meta_description: string | null;
  social_image: string | null;
};

type DbArticleSummary = Pick<
  DbArticle,
  "id" | "title" | "slug" | "category" | "source" | "public_path" |
  "author" | "excerpt" | "featured_image" | "featured_image_alt" |
  "published_at" | "updated_at"
>;

function publicSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createSupabaseClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function newsroomUrl(article: Pick<DbArticle, "slug" | "published_at"> & { public_path?: string | null }) {
  if (article.public_path) return article.public_path;
  const date = new Date(article.published_at);
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `/${year}/${month}/${article.slug}.html`;
}

function normalizeLabel(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function canonicalCategory(labels: string[], title = "") {
  const normalizedLabels = labels.map(normalizeLabel);
  for (const category of CANONICAL_CATEGORIES) {
    if (normalizedLabels.some((label) => CATEGORY_ALIASES[category].includes(label))) return category;
  }
  const normalizedTitle = normalizeLabel(title);
  for (const category of CANONICAL_CATEGORIES) {
    if (CATEGORY_ALIASES[category].some((alias) => normalizedTitle.includes(alias))) return category;
  }
  return "Andaman News";
}

function databaseDateToIso(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid publication date returned by the content database.");
  }
  return date.toISOString();
}

function mapDbArticle(article: DbArticle): PublishedStory {
  const category = canonicalCategory([article.category], article.title);
  return {
    source: article.source === "blogger" ? "blogger" : "newsroom",
    id: `${article.source === "blogger" ? "blogger" : "newsroom"}-${article.id}`,
    title: article.title,
    slug: article.slug,
    category,
    author: article.author,
    excerpt: article.excerpt || "",
    bodyHtml: rewriteSupabaseStorageUrlsInHtml(article.body_html || ""),
    featuredImage: rewriteSupabaseStorageUrl(article.featured_image),
    featuredImageAlt: article.featured_image_alt,
    featuredImageCaption: article.featured_image_caption,
    publishedAt: databaseDateToIso(article.published_at),
    updatedAt: databaseDateToIso(article.updated_at),
    url: newsroomUrl(article),
    labels: [category],
    seoTitle: article.seo_title,
    metaDescription: article.meta_description,
    socialImage: rewriteSupabaseStorageUrl(article.social_image),
  };
}


function mapDbArticleSummary(article: DbArticleSummary): PublishedStory {
  const category = canonicalCategory([article.category], article.title);
  return {
    source: article.source === "blogger" ? "blogger" : "newsroom",
    id: `${article.source === "blogger" ? "blogger" : "newsroom"}-${article.id}`,
    title: article.title,
    slug: article.slug,
    category,
    author: article.author,
    excerpt: article.excerpt || "",
    bodyHtml: "",
    featuredImage: rewriteSupabaseStorageUrl(article.featured_image),
    featuredImageAlt: article.featured_image_alt,
    featuredImageCaption: null,
    publishedAt: databaseDateToIso(article.published_at),
    updatedAt: databaseDateToIso(article.updated_at),
    url: newsroomUrl(article),
    labels: [category],
  };
}

function mapLegacyArticle(article: Article): PublishedStory {
  const category = canonicalCategory(article.labels, article.title);
  return {
    source: "blogger",
    id: String(article.id),
    title: article.title,
    slug: articleSlug(article),
    category,
    author: article.author || "Dweep Tulika",
    excerpt: article.description || "",
    bodyHtml: article.html,
    featuredImage: articleImage(article),
    featuredImageAlt: articleImage(article) ? article.title : null,
    featuredImageCaption: null,
    publishedAt: article.published,
    updatedAt: article.updated || article.published,
    url: article.filename,
    labels: [category, ...article.labels.filter((label) => normalizeLabel(label) !== normalizeLabel(category))],
  };
}


export type Advertisement = {
  id: string;
  name: string;
  advertiser: string;
  imageUrl: string;
  targetUrl: string | null;
  placement: "homepage" | "article" | "sidebar";
};

async function fetchActiveAdvertisements(
  placement: Advertisement["placement"],
  provider: "neon" | "supabase",
): Promise<Advertisement[]> {
  if (provider === "neon") {
    type NeonAdvertisement = {
      id: string; name: string; advertiser: string; image_url: string;
      target_url: string | null; placement: Advertisement["placement"];
    };
    const rows = await queryNeon<NeonAdvertisement>(
      `select id, name, advertiser, image_url, target_url, placement
       from public.advertisements
       where placement = $1 and active = true
         and (starts_at is null or starts_at <= now())
         and (ends_at is null or ends_at >= now())
       order by created_at desc`,
      [placement],
    );
    return rows.map((ad) => ({
      id: ad.id, name: ad.name, advertiser: ad.advertiser,
      imageUrl: rewriteSupabaseStorageUrl(ad.image_url) || ad.image_url,
      targetUrl: ad.target_url, placement: ad.placement,
    }));
  }

  const supabase = publicSupabase();
  if (!supabase) return [];
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("advertisements")
    .select("id,name,advertiser,image_url,target_url,placement")
    .eq("placement", placement)
    .eq("active", true)
    .or("starts_at.is.null,starts_at.lte." + now)
    .or("ends_at.is.null,ends_at.gte." + now)
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data.map((ad) => ({
    id: ad.id, name: ad.name, advertiser: ad.advertiser,
    imageUrl: rewriteSupabaseStorageUrl(ad.image_url) || ad.image_url,
    targetUrl: ad.target_url, placement: ad.placement,
  }));
}

const getCachedActiveAdvertisements = unstable_cache(
  fetchActiveAdvertisements,
  ["active-advertisements-v1"],
  { revalidate: 300, tags: ["advertisements"] },
);

export async function getActiveAdvertisements(placement: Advertisement["placement"]): Promise<Advertisement[]> {
  return getCachedActiveAdvertisements(placement, isNeonContentDatabase() ? "neon" : "supabase");
}

export type ActiveTeamMember = {
  name: string;
  designation: string;
  department?: string | null;
  biography: string;
  tagline: string | null;
  image_url: string | null;
};

async function fetchActiveTeamMembers(provider: "neon" | "supabase"): Promise<ActiveTeamMember[]> {
  if (provider === "neon") {
    const rows = await queryNeon<ActiveTeamMember>(
      `select name, designation, department, biography, tagline, image_url
       from public.team_members
       where is_active = true
       order by sort_order asc, created_at asc`,
    );
    return rows.map((member) => ({
      ...member,
      image_url: rewriteSupabaseStorageUrl(member.image_url),
    }));
  }

  const supabase = publicSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("team_members")
    .select("name,designation,department,biography,tagline,image_url")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error || !data) return [];
  return (data as ActiveTeamMember[]).map((member) => ({
    ...member,
    image_url: rewriteSupabaseStorageUrl(member.image_url),
  }));
}

const getCachedActiveTeamMembers = unstable_cache(
  fetchActiveTeamMembers,
  ["active-team-members-v1"],
  { revalidate: 600, tags: ["team-members"] },
);

export async function getActiveTeamMembers(): Promise<ActiveTeamMember[]> {
  return getCachedActiveTeamMembers(isNeonContentDatabase() ? "neon" : "supabase");
}
async function fetchPublishedNewsroomArticles(provider: "neon" | "supabase"): Promise<PublishedStory[]> {
  if (provider === "neon") {
    const rows = await queryNeon<DbArticleSummary>(
      `select id, title, slug, category, source, public_path, author, excerpt,
              featured_image, featured_image_alt, published_at, updated_at
       from public.articles
       where status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
       order by published_at desc`,
    );
    return rows.map(mapDbArticleSummary);
  }

  const supabase = publicSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("articles")
    .select("id,title,slug,category,source,public_path,author,excerpt,featured_image,featured_image_alt,published_at,updated_at")
    .in("status", ["published", "scheduled"])
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false });
  if (error || !data) return [];
  return (data as DbArticleSummary[]).map(mapDbArticleSummary);
}

const getCachedPublishedNewsroomArticles = unstable_cache(
  fetchPublishedNewsroomArticles,
  ["published-newsroom-articles-v1"],
  { revalidate: 600, tags: ["published-newsroom-articles"] },
);

export async function getPublishedNewsroomArticles(): Promise<PublishedStory[]> {
  return getCachedPublishedNewsroomArticles(isNeonContentDatabase() ? "neon" : "supabase");
}

export function normalizePublicPath(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed, "https://dweeptulika.in");
    return parsed.pathname.replace(/\/+$/, "") || "/";
  } catch {
    return (trimmed.startsWith("/") ? trimmed : "/" + trimmed).replace(/\/+$/, "") || "/";
  }
}


export async function getAllPublishedArticles(): Promise<PublishedStory[]> {
  const newsroom = await getPublishedNewsroomArticles();
  const newsroomByPath = new Map<string, PublishedStory>();
  for (const article of newsroom) {
    const path = normalizePublicPath(article.url);
    if (!newsroomByPath.has(path)) newsroomByPath.set(path, article);
  }
  const adoptedPaths = new Set(newsroomByPath.keys());
  const blogger = liveArticles
    .map(mapLegacyArticle)
    .filter(article => !adoptedPaths.has(normalizePublicPath(article.url)));
  return [...newsroomByPath.values(), ...blogger]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

async function fetchPublishedNewsroomArticleByPath(year: string, month: string, slug: string, provider: "neon" | "supabase"): Promise<PublishedStory | null> {
  const normalizedSlug = slug.replace(/\.html$/, "");
  const requestedPath = `/${year}/${month}/${normalizedSlug}.html`;
  const selectFields = "id,title,slug,category,source,legacy_id,legacy_url,public_path,author,excerpt,body_html,featured_image,featured_image_alt,featured_image_caption,seo_title,meta_description,social_image,published_at,updated_at";
  if (provider === "neon") {
    const pathRows = await queryNeon<DbArticle>(
      `select ${selectFields} from public.articles
       where public_path = $1 and status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
       limit 1`,
      [requestedPath],
    );
    if (pathRows[0]) return mapDbArticle(pathRows[0]);

    const slugRows = await queryNeon<DbArticle>(
      `select ${selectFields} from public.articles
       where slug = $1 and status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
       limit 1`,
      [normalizedSlug],
    );
    if (!slugRows[0]) return null;
    const article = mapDbArticle(slugRows[0]);
    return normalizePublicPath(article.url) === normalizePublicPath(requestedPath)
      ? article
      : null;
  }

  const supabase = publicSupabase();
  if (!supabase) return null;
  const { data: pathMatch } = await supabase
    .from("articles").select(selectFields)
    .eq("public_path", requestedPath)
    .in("status", ["published", "scheduled"])
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .maybeSingle();
  if (pathMatch) return mapDbArticle(pathMatch as DbArticle);

  const { data, error } = await supabase
    .from("articles").select(selectFields)
    .eq("slug", normalizedSlug)
    .in("status", ["published", "scheduled"])
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .maybeSingle();
  if (error || !data) return null;
  const article = mapDbArticle(data as DbArticle);
  if (normalizePublicPath(article.url) !== normalizePublicPath(requestedPath)) return null;
  return article;
}

const getCachedPublishedNewsroomArticleByPath = unstable_cache(
  fetchPublishedNewsroomArticleByPath,
  ["published-newsroom-article-by-path-v1"],
  { revalidate: 900, tags: ["published-newsroom-articles"] },
);

export async function getPublishedNewsroomArticleByPath(
  year: string,
  month: string,
  slug: string,
): Promise<PublishedStory | null> {
  return getCachedPublishedNewsroomArticleByPath(year, month, slug, isNeonContentDatabase() ? "neon" : "supabase");
}

export async function findArticleByPath(year: string, month: string, slug: string): Promise<PublishedStory | null> {
  const newsroom = await getPublishedNewsroomArticleByPath(year, month, slug);
  if (newsroom) return newsroom;
  const legacy = articleFromPath(year, month, slug);
  return legacy ? mapLegacyArticle(legacy) : null;
}

export async function allPublishedLabels(): Promise<string[]> {
  const stories = await getAllPublishedArticles();
  return [...new Set(stories.flatMap((story) => story.labels))].filter(Boolean).sort((a, b) => a.localeCompare(b));
}

export function articleFromPath(year: string, month: string, slug: string) {
  // Next.js can pass percent-encoded path segments through to dynamic route params.
  // Decode safely so legacy Blogger filenames containing spaces still match their
  // original stored URL; retain the original value if it is malformed.
  let decodedSlug = slug;
  try {
    decodedSlug = decodeURIComponent(slug);
  } catch {
    decodedSlug = slug;
  }
  const normalizedSlug = decodedSlug.replace(/\.html$/, "");
  const filename = `/${year}/${month}/${normalizedSlug}.html`;
  return liveArticles.find((a) => a.filename === filename);
}

export function articleSlug(a: Article) {
  return a.filename.replace(/^\/[0-9]{4}\/[0-9]{2}\//, "").replace(/\.html$/, "");
}

export function articleImage(a: Article) {
  const match = a.html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1] || null;
}

export function categoryPath(label: string) {
  const normalized = normalizeLabel(label);
  return CATEGORY_PATHS[normalized] || normalized.replace(/\s+/g, "-");
}

export function pageFromSlug(slug: string) {
  const normalizedSlug = slug.replace(/\.html$/, "");
  return pages.find((p) => p.filename === `/p/${normalizedSlug}.html`);
}

export function allLabels() {
  return [...new Set(liveArticles.flatMap((a) => a.labels))].filter(Boolean).sort((a, b) => a.localeCompare(b));
}
