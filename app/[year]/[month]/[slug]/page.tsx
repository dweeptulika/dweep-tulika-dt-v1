import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { articleJsonLd, breadcrumbJsonLd, canonicalSiteUrl } from "@/lib/seo";
import { AdSlot } from "@/components/AdSlot";
import { findArticleByPath, getPublishedArticleRouteRecords, categoryPath } from "@/lib/data";
import { sanitizeArticleHtml } from "@/lib/security";

export const revalidate = 60;

export async function generateStaticParams() {
  const routes = await getPublishedArticleRouteRecords();
  return routes.map((article) => { const m = article.url.match(/^\/(\d{4})\/(\d{2})\/(.+)\.html$/); return m ? { year: m[1], month: m[2], slug: m[3] } : null; }).filter(Boolean) as {year:string;month:string;slug:string}[];
}

export async function generateMetadata({ params }: { params: Promise<{year:string;month:string;slug:string}> }): Promise<Metadata> {
  const p=await params; const article=await findArticleByPath(p.year,p.month,p.slug);
  if(!article) return {};
  const description = article.metaDescription?.trim() || article.excerpt?.trim() || `Read ${article.title} on Dweep Tulika, covering news and public affairs from the Andaman & Nicobar Islands.`;
  const rawTitle = article.seoTitle?.trim() || article.title;
  // The root metadata template appends "| Dweep Tulika"; avoid repeating it when an SEO title already includes it.
  const title = rawTitle.replace(/\s*\|\s*Dweep Tulika\s*$/i, "").trim() || article.title;
  const image = article.socialImage || article.featuredImage || undefined;
  const url = canonicalSiteUrl(article.url);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      siteName: "Dweep Tulika",
      title,
      description,
      url,
      publishedTime: article.publishedAt,
      modifiedTime: article.updatedAt || article.publishedAt,
      authors: article.author ? [article.author] : ["Dweep Tulika"],
      images: image ? [{ url: image, alt: article.title }] : undefined,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function Article({params}:{params:Promise<{year:string;month:string;slug:string}>}) {
  const p=await params; const article=await findArticleByPath(p.year,p.month,p.slug); if(!article) notFound();
  const url=canonicalSiteUrl(article.url);
  return <div className="container"><div className="breadcrumbs"><Link href="/">Home</Link> / <Link href={"/category/"+categoryPath(article.category)}>{article.category}</Link></div><article className="article"><div className="kicker">{article.labels.slice(0,4).join(" · ") || "News"}</div><h1>{article.title}</h1>{article.excerpt && <p className="dek">{article.excerpt}</p>}<div className="meta">By {article.author || "Dweep Tulika"} · {new Date(article.publishedAt).toLocaleDateString("en-IN",{dateStyle:"long",timeZone:"Asia/Kolkata"})}{article.source === "blogger" ? null : null}</div><AdSlot placement="article" />{article.source === "newsroom" && article.featuredImage && <figure className="articleFeaturedFigure"><div className="articleFeaturedImage"><Image src={article.featuredImage} alt={article.featuredImageAlt?.trim() || article.title} fill sizes="(max-width: 900px) 100vw, 900px" /></div>{article.featuredImageCaption?.trim() && <figcaption>{article.featuredImageCaption}</figcaption>}</figure>}<div className="articlebody" dangerouslySetInnerHTML={{__html:sanitizeArticleHtml(article.bodyHtml)}} /><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(articleJsonLd(article,url))}} /><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(breadcrumbJsonLd(article,url))}} /></article></div>;
}
