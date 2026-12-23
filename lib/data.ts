import articles from "@/data/articles.json";
import pages from "@/data/pages.json";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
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
    bodyHtml: article.body_html || "",
    featuredImage: article.featured_image,
    featuredImageAlt: article.featured_image_alt,
    featuredImageCaption: article.featured_image_caption,
    publishedAt: databaseDateToIso(article.published_at),
    updatedAt: databaseDateToIso(article.updated_at),
    url: newsroomUrl(article),
    labels: [category],
    seoTitle: article.seo_title,
    metaDescription: article.meta_description,
    socialImage: article.social_image,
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

export async function getActiveAdvertisements(placement: Advertisement["placement"]): Promise<Advertisement[]> {
  if (isNeonContentDatabase()) {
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
      imageUrl: ad.image_url, targetUrl: ad.target_url, placement: ad.placement,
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
  return data.map((ad) => ({ id: ad.id, name: ad.name, advertiser: ad.advertiser, imageUrl: ad.image_url, targetUrl: ad.target_url, placement: ad.placement }));
}
const PUBLIC_ARTICLE_SELECT_FIELDS = "id,title,slug,category,source,legacy_id,legacy_url,public_path,author,excerpt,featured_image,featured_image_alt,featured_image_caption,seo_title,meta_description,social_image,published_at,updated_at";
const ARTICLE_DETAIL_SELECT_FIELDS = PUBLIC_ARTICLE_SELECT_FIELDS.replace("excerpt,", "excerpt,body_html,");

export type PublishedArticleRoute = {
  url: string;
  publishedAt: string;
  updatedAt: string;
};

export async function getPublishedArticleRouteRecords(): Promise<PublishedArticleRoute[]> {
  type RouteRow = {
    slug: string;
    public_path: string | null;
    published_at: string | Date;
    updated_at: string | Date;
  };
  let newsroom: PublishedArticleRoute[] = [];

  if (isNeonContentDatabase()) {
    const rows = await queryNeon<RouteRow>(
      `select slug, public_path, published_at, updated_at
       from public.articles
       where status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
       order by published_at desc`,
    );
    newsroom = rows.map((row) => ({
      url: newsroomUrl(row),
      publishedAt: databaseDateToIso(row.published_at),
      updatedAt: databaseDateToIso(row.updated_at),
    }));
  } else {
    const supabase = publicSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from("articles")
        .select("slug,public_path,published_at,updated_at")
        .in("status", ["published", "scheduled"])
        .not("published_at", "is", null)
        .lte("published_at", new Date().toISOString())
        .order("published_at", { ascending: false });
      if (!error && data) {
        newsroom = (data as RouteRow[]).map((row) => ({
          url: newsroomUrl(row),
          publishedAt: databaseDateToIso(row.published_at),
          updatedAt: databaseDateToIso(row.updated_at),
        }));
      }
    }
  }

  const byPath = new Map<string, PublishedArticleRoute>();
  for (const record of newsroom) byPath.set(normalizePublicPath(record.url), record);
  for (const article of liveArticles) {
    const legacy = mapLegacyArticle(article);
    const path = normalizePublicPath(legacy.url);
    if (!byPath.has(path)) {
      byPath.set(path, {
        url: legacy.url,
        publishedAt: legacy.publishedAt,
        updatedAt: legacy.updatedAt,
      });
    }
  }
  return [...byPath.values()].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
  );
}

export async function getPublishedArticlesSince(cutoffIso: string): Promise<PublishedStory[]> {
  let newsroom: PublishedStory[] = [];
  if (isNeonContentDatabase()) {
    const rows = await queryNeon<DbArticle>(
      `select ${PUBLIC_ARTICLE_SELECT_FIELDS}
       from public.articles
       where status in ('published', 'scheduled')
         and published_at is not null
         and published_at <= now()
         and published_at >= $1
       order by published_at desc
       limit 1000`,
      [cutoffIso],
    );
    newsroom = rows.map(mapDbArticle);
  } else {
    const supabase = publicSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from("articles")
        .select(PUBLIC_ARTICLE_SELECT_FIELDS)
        .in("status", ["published", "scheduled"])
        .not("published_at", "is", null)
        .gte("published_at", cutoffIso)
        .lte("published_at", new Date().toISOString())
        .order("published_at", { ascending: false })
        .limit(1000);
      if (!error && data) newsroom = (data as DbArticle[]).map(mapDbArticle);
    }
  }
  const byPath = new Map<string, PublishedStory>();
  for (const article of newsroom) byPath.set(normalizePublicPath(article.url), article);
  for (const article of liveArticles) {
    const legacy = mapLegacyArticle(article);
    if (Date.parse(legacy.publishedAt) < Date.parse(cutoffIso)) continue;
    const path = normalizePublicPath(legacy.url);
    if (!byPath.has(path)) byPath.set(path, legacy);
  }
  return [...byPath.values()]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, 1000);
}

export async function getPublishedNewsroomArticles(): Promise<PublishedStory[]> {
  if (isNeonContentDatabase()) {
    const rows = await queryNeon<DbArticle>(
      `select ${PUBLIC_ARTICLE_SELECT_FIELDS}
       from public.articles
       where status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
       order by published_at desc`,
    );
    return rows.map(mapDbArticle);
  }

  const supabase = publicSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("articles")
    .select(PUBLIC_ARTICLE_SELECT_FIELDS)
    .in("status", ["published", "scheduled"])
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .order("published_at", { ascending: false });
  if (error || !data) return [];
  return (data as DbArticle[]).map(mapDbArticle);
}

export async function getPublishedArticlesByCategory(category: string): Promise<PublishedStory[]> {
  const canonical = CANONICAL_CATEGORIES.find(
    (value) => normalizeLabel(value) === normalizeLabel(category),
  ) || category;
  const aliases = (CATEGORY_ALIASES[canonical] || [canonical]).map(normalizeLabel);
  let newsroom: PublishedStory[] = [];

  if (isNeonContentDatabase()) {
    const rows = await queryNeon<DbArticle>(
      `select ${PUBLIC_ARTICLE_SELECT_FIELDS}
       from public.articles
       where status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
         and lower(trim(category)) = any($1::text[])
       order by published_at desc`,
      [aliases],
    );
    newsroom = rows.map(mapDbArticle);
  } else {
    const supabase = publicSupabase();
    if (supabase) {
      const filters = aliases.map((value) => `category.ilike.${value}`).join(",");
      const { data, error } = await supabase
        .from("articles")
        .select(PUBLIC_ARTICLE_SELECT_FIELDS)
        .in("status", ["published", "scheduled"])
        .not("published_at", "is", null)
        .lte("published_at", new Date().toISOString())
        .or(filters)
        .order("published_at", { ascending: false });
      if (!error && data) newsroom = (data as DbArticle[]).map(mapDbArticle);
    }
  }

  const newsroomByPath = new Map<string, PublishedStory>();
  for (const article of newsroom) {
    if (article.category.toLowerCase() !== canonical.toLowerCase()) continue;
    const path = normalizePublicPath(article.url);
    if (!newsroomByPath.has(path)) newsroomByPath.set(path, article);
  }
  const adoptedPaths = new Set(newsroomByPath.keys());
  const blogger = liveArticles
    .map(mapLegacyArticle)
    .filter((article) =>
      article.category.toLowerCase() === canonical.toLowerCase() &&
      !adoptedPaths.has(normalizePublicPath(article.url)),
    );
  return [...newsroomByPath.values(), ...blogger]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

function isValidIsoDate(value: string) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export async function searchPublishedArticles(query: string, date: string): Promise<PublishedStory[]> {
  date = isValidIsoDate(date) ? date : "";
  const term = query.trim();
  // Treat search operators as ordinary punctuation, not SQL/PostgREST wildcards.
  const safeTerm = term.replace(/[%,()_]/g, " ").trim();
  if (!safeTerm && !date) return [];
  let newsroom: PublishedStory[] = [];

  if (isNeonContentDatabase()) {
    const rows = await queryNeon<DbArticle>(
      `select ${PUBLIC_ARTICLE_SELECT_FIELDS}
       from public.articles
       where status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
         and (
           $1 = '' or title ilike ('%' || $1 || '%')
           or coalesce(excerpt, '') ilike ('%' || $1 || '%')
           or coalesce(author, '') ilike ('%' || $1 || '%')
           or coalesce(category, '') ilike ('%' || $1 || '%')
         )
         and (
           $2 = '' or (
             published_at >= $2::date
             and published_at < ($2::date + interval '1 day')
           )
         )
       order by published_at desc`,
      [safeTerm, date],
    );
    newsroom = rows.map(mapDbArticle);
  } else {
    const supabase = publicSupabase();
    if (supabase) {
      let request = supabase
        .from("articles")
        .select(PUBLIC_ARTICLE_SELECT_FIELDS)
        .in("status", ["published", "scheduled"])
        .not("published_at", "is", null)
        .lte("published_at", new Date().toISOString());
      if (safeTerm) {
        request = request.or(
          `title.ilike.%${safeTerm}%,excerpt.ilike.%${safeTerm}%,author.ilike.%${safeTerm}%,category.ilike.%${safeTerm}%`,
        );
      }
      if (date) {
        request = request
          .gte("published_at", `${date}T00:00:00.000Z`)
          .lt("published_at", new Date(new Date(`${date}T00:00:00.000Z`).getTime() + 86400000).toISOString());
      }
      const { data, error } = await request.order("published_at", { ascending: false });
      if (!error && data) newsroom = (data as DbArticle[]).map(mapDbArticle);
    }
  }

  const newsroomByPath = new Map<string, PublishedStory>();
  for (const article of newsroom) {
    const path = normalizePublicPath(article.url);
    if (!newsroomByPath.has(path)) newsroomByPath.set(path, article);
  }
  const adoptedPaths = new Set(newsroomByPath.keys());
  const blogger = liveArticles
    .map(mapLegacyArticle)
    .filter((article) => {
      if (adoptedPaths.has(normalizePublicPath(article.url))) return false;
      if (date && isoDateForData(article.publishedAt) !== date) return false;
      if (!safeTerm) return true;
      const haystack = [article.title, article.excerpt, article.author, article.category, ...article.labels]
        .join(" ").toLowerCase();
      return haystack.includes(safeTerm.toLowerCase());
    });
  return [...newsroomByPath.values(), ...blogger]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

function isoDateForData(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString().slice(0, 10);
}

export async function getPublishedNewsDatesForMonth(month: string): Promise<string[]> {
  if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 1));
  const startIso = start.toISOString();
  const endIso = end.toISOString();
  const dates = new Set<string>();

  if (isNeonContentDatabase()) {
    const rows = await queryNeon<{ published_date: string | Date }>(
      `select distinct (published_at at time zone 'UTC')::date as published_date
       from public.articles
       where status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
         and published_at >= $1 and published_at < $2`,
      [startIso, endIso],
    );
    for (const row of rows) dates.add(isoDateForData(String(row.published_date).slice(0, 10)));
  } else {
    const supabase = publicSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from("articles")
        .select("published_at")
        .in("status", ["published", "scheduled"])
        .not("published_at", "is", null)
        .gte("published_at", startIso)
        .lt("published_at", endIso)
        .lte("published_at", new Date().toISOString());
      if (!error && data) {
        for (const row of data) dates.add(isoDateForData(row.published_at));
      }
    }
  }

  for (const article of liveArticles) {
    const storyDate = isoDateForData(article.published);
    if (storyDate.startsWith(month + "-")) dates.add(storyDate);
  }
  return [...dates].sort();
}

export async function getLatestPublishedArticles(limit = 18): Promise<PublishedStory[]> {
  const safeLimit = Math.max(1, Math.min(Math.floor(limit), 100));
  let newsroom: PublishedStory[] = [];

  if (isNeonContentDatabase()) {
    const rows = await queryNeon<DbArticle>(
      `select ${PUBLIC_ARTICLE_SELECT_FIELDS}
       from public.articles
       where status in ('published', 'scheduled')
         and published_at is not null and published_at <= now()
       order by published_at desc
       limit $1`,
      [safeLimit],
    );
    newsroom = rows.map(mapDbArticle);
  } else {
    const supabase = publicSupabase();
    if (supabase) {
      const { data, error } = await supabase
        .from("articles")
        .select(PUBLIC_ARTICLE_SELECT_FIELDS)
        .in("status", ["published", "scheduled"])
        .not("published_at", "is", null)
        .lte("published_at", new Date().toISOString())
        .order("published_at", { ascending: false })
        .limit(safeLimit);
      if (!error && data) newsroom = (data as DbArticle[]).map(mapDbArticle);
    }
  }

  const newsroomByPath = new Map<string, PublishedStory>();
  for (const article of newsroom) {
    const path = normalizePublicPath(article.url);
    if (!newsroomByPath.has(path)) newsroomByPath.set(path, article);
  }
  const adoptedPaths = new Set(newsroomByPath.keys());
  const blogger = liveArticles
    .map(mapLegacyArticle)
    .filter((article) => !adoptedPaths.has(normalizePublicPath(article.url)));
  return [...newsroomByPath.values(), ...blogger]
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, safeLimit);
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

export async function getPublishedNewsroomArticleByPath(year: string, month: string, slug: string): Promise<PublishedStory | null> {
  const normalizedSlug = slug.replace(/\.html$/, "");
  const requestedPath = `/${year}/${month}/${normalizedSlug}.html`;
  const selectFields = ARTICLE_DETAIL_SELECT_FIELDS;
  if (isNeonContentDatabase()) {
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
    .from("articles").select("id,title,slug,category,source,legacy_id,legacy_url,public_path,author,excerpt,body_html,featured_image,featured_image_alt,featured_image_caption,seo_title,meta_description,social_image,published_at,updated_at")
    .eq("public_path", requestedPath)
    .in("status", ["published", "scheduled"])
    .not("published_at", "is", null)
    .lte("published_at", new Date().toISOString())
    .maybeSingle();
  if (pathMatch) return mapDbArticle(pathMatch as DbArticle);

  const { data, error } = await supabase
    .from("articles").select("id,title,slug,category,source,legacy_id,legacy_url,public_path,author,excerpt,body_html,featured_image,featured_image_alt,featured_image_caption,seo_title,meta_description,social_image,published_at,updated_at")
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
