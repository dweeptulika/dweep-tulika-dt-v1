"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth/client";
import { RichTextEditor } from "@/components/RichTextEditor";
import { AdvertisementPanel } from "@/components/AdvertisementPanel";

const categories = ["Andaman News", "National", "International News", "Politics", "Crime", "Education", "Editorial", "Culture", "Business", "Sports"];
type ArticleStatus = "draft" | "published" | "scheduled";
type ArticleRow = {
  id: string; title: string; slug: string; category: string; source?: "blogger" | "newsroom"; public_path?: string | null; author: string; excerpt: string;
  body_html: string; featured_image: string | null; featured_image_alt: string | null; featured_image_caption: string | null; seo_title: string | null;
  meta_description: string | null; social_image: string | null; status: ArticleStatus;
  scheduled_for: string | null; published_at: string | null; updated_at: string;
};
type LegacyArticle = {
  id: string; title: string; slug: string; publicPath: string; category: string;
  author: string; excerpt: string; featuredImage: string | null;
  publishedAt: string; updatedAt: string; labels: string[];
};

function normalizePublicPath(value: string) {
  try { return new URL(value, "https://dweeptulika.in").pathname.replace(/\/+$/, "") || "/"; }
  catch { return (value.startsWith("/") ? value : "/" + value).replace(/\/+$/, "") || "/"; }
}

function makeSlug(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-");
}

function toLocalDateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function AdminPage() {
  const router = useRouter();

  const [sessionReady, setSessionReady] = useState(false);
  const [activeTab, setActiveTab] = useState<"write" | "ads" | "stories">("write");
  const [articles, setArticles] = useState<ArticleRow[]>([]);
  const [articlesLoading, setArticlesLoading] = useState(true);
  const [articleLoadError, setArticleLoadError] = useState<string | null>(null);
  const [legacyArticles, setLegacyArticles] = useState<LegacyArticle[]>([]);
  const [legacyLoadError, setLegacyLoadError] = useState(false);
  const [legacyPage, setLegacyPage] = useState(1);
  const adoptionDisabledForPreview = false;

  const [librarySource, setLibrarySource] = useState<"all" | "newsroom" | "blogger">("all");
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryStatus, setLibraryStatus] = useState<"all" | ArticleStatus>("all");
  const [libraryCategory, setLibraryCategory] = useState("all");
  const [librarySort, setLibrarySort] = useState<"updated" | "published" | "title">("updated");
  const [libraryPage, setLibraryPage] = useState(1);
  const libraryPageSize = 20;
  const filteredArticles = useMemo(() => {
    const query = librarySearch.trim().toLowerCase();
    return articles.filter(article => {
      const matchesQuery = !query || [article.title, article.slug, article.excerpt, article.author]
        .some(value => (value || "").toLowerCase().includes(query));
      const effectiveStatus = article.scheduled_for && new Date(article.scheduled_for).getTime() > Date.now()
        ? "scheduled" : article.status;
      const matchesSource = librarySource === "all" || (librarySource === "blogger" ? article.source === "blogger" : article.source !== "blogger");
      return matchesQuery
        && matchesSource
        && (libraryStatus === "all" || effectiveStatus === libraryStatus)
        && (libraryCategory === "all" || article.category === libraryCategory);
    }).sort((a, b) => {
      if (librarySort === "title") return a.title.localeCompare(b.title);
      if (librarySort === "published") return new Date(b.published_at || b.updated_at).getTime() - new Date(a.published_at || a.updated_at).getTime();
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }, [articles, librarySearch, libraryStatus, libraryCategory, librarySort, librarySource]);
  const libraryPageCount = Math.max(1, Math.ceil(filteredArticles.length / libraryPageSize));
  const pagedArticles = filteredArticles.slice((libraryPage - 1) * libraryPageSize, libraryPage * libraryPageSize);
  const availableLegacyArticles = useMemo(() => legacyArticles.filter(legacy =>
    !articles.some(article => Boolean(article.public_path) && normalizePublicPath(article.public_path || "") === normalizePublicPath(legacy.publicPath))
  ), [legacyArticles, articles]);
  const filteredLegacyArticles = useMemo(() => {
    const query = librarySearch.trim().toLowerCase();
    return availableLegacyArticles.filter(legacy => {
      const matchesQuery = !query || [legacy.title, legacy.slug, legacy.excerpt, legacy.author, legacy.category, legacy.publicPath, ...legacy.labels]
        .some(value => (value || "").toLowerCase().includes(query));
      const matchesStatus = libraryStatus === "all" || libraryStatus === "published";
      const matchesCategory = libraryCategory === "all" || legacy.category === libraryCategory || legacy.labels.includes(libraryCategory);
      const matchesSource = librarySource === "all" || librarySource === "blogger";
      return matchesQuery && matchesStatus && matchesCategory && matchesSource;
    }).sort((a, b) => Date.parse(b.updatedAt || b.publishedAt) - Date.parse(a.updatedAt || a.publishedAt));
  }, [availableLegacyArticles, librarySearch, libraryStatus, libraryCategory, librarySource]);
  const legacyPageSize = 20;
  const legacyPageCount = Math.max(1, Math.ceil(filteredLegacyArticles.length / legacyPageSize));
  const pagedLegacyArticles = filteredLegacyArticles.slice((legacyPage - 1) * legacyPageSize, legacyPage * legacyPageSize);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState(""); const [slug, setSlug] = useState("");
  const [category, setCategory] = useState(categories[0]); const [author, setAuthor] = useState("Dweep Tulika");
  const [excerpt, setExcerpt] = useState(""); const [body, setBody] = useState("");
  const [featuredImage, setFeaturedImage] = useState(""); const [featuredImageAlt, setFeaturedImageAlt] = useState(""); const [featuredImageCaption, setFeaturedImageCaption] = useState(""); const [seoTitle, setSeoTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState(""); const [socialImage, setSocialImage] = useState("");
  const [scheduledFor, setScheduledFor] = useState(""); const [publicationDate, setPublicationDate] = useState(""); const [status, setStatus] = useState<ArticleStatus>("draft");
  const [originalPublishedAt, setOriginalPublishedAt] = useState<string | null>(null);
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState(false);


  useEffect(() => {
    authClient.auth.getUser().then(({ data, error }) => {
      if (error || !data?.user) router.replace("/admin/login");
      else { setSessionReady(true); void loadArticles(); }
    }).catch(() => router.replace("/admin/login"));
  }, [router]);



  async function loadArticles() {
    setArticlesLoading(true); setArticleLoadError(null);
    try {
      const response = await fetch("/api/admin/articles", { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 ? "Your session has expired. Please sign in again." : "Could not load newsroom articles.");
      const data = await response.json();
      setArticles(Array.isArray(data) ? data as ArticleRow[] : []);
    } catch (error) {
      setArticleLoadError(error instanceof Error ? error.message : "Could not load newsroom articles.");
      setArticles([]);
    } finally { setArticlesLoading(false); }
    try {
      const response = await fetch("/api/admin/legacy-articles", { cache: "no-store" });
      if (!response.ok) throw new Error("Legacy archive request failed");
      const result = await response.json();
      if (!Array.isArray(result)) throw new Error("Unexpected legacy archive response");
      setLegacyArticles(result as LegacyArticle[]); setLegacyLoadError(false);
    } catch { setLegacyArticles([]); setLegacyLoadError(true); }
  }



  async function adoptLegacyArticle(summary: LegacyArticle) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin/legacy-articles", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicPath: summary.publicPath }),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(result.error || "The legacy story could not be adopted."); return; }
      const article = result as ArticleRow;
      setEditingId(article.id); setTitle(article.title); setSlug(article.slug); setCategory(article.category);
      setAuthor(article.author || "Dweep Tulika"); setExcerpt(article.excerpt || ""); setBody(article.body_html || "");
      setFeaturedImage(article.featured_image || ""); setFeaturedImageAlt(article.featured_image_alt || article.title); setFeaturedImageCaption(article.featured_image_caption || ""); setSeoTitle(article.seo_title || article.title);
      setMetaDescription(article.meta_description || article.excerpt || ""); setSocialImage(article.social_image || "");
      setScheduledFor(""); setPublicationDate(toLocalDateTimeInput(article.published_at));
      setOriginalPublishedAt(article.published_at); setStatus("published");
      setMessage("Legacy Blogger story adopted into the isolated preview newsroom. Its original public URL and publication date are preserved.");
      await loadArticles(); window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { setMessage("The legacy story could not be adopted. The source archive remains unchanged."); }
    finally { setBusy(false); }
  }



  function resetEditor() {
    setEditingId(null); setTitle(""); setSlug(""); setCategory(categories[0]); setAuthor("Dweep Tulika");
    setExcerpt(""); setBody(""); setFeaturedImage(""); setFeaturedImageAlt(""); setFeaturedImageCaption(""); setSeoTitle(""); setMetaDescription("");
    setSocialImage(""); setScheduledFor(""); setPublicationDate(""); setStatus("draft"); setOriginalPublishedAt(null); setMessage("");
  }

  function editArticle(article: ArticleRow) {
    setEditingId(article.id); setTitle(article.title); setSlug(article.slug); setCategory(article.category);
    setAuthor(article.author); setExcerpt(article.excerpt); setBody(article.body_html); setFeaturedImage(article.featured_image || ""); setFeaturedImageAlt(article.featured_image_alt || article.title); setFeaturedImageCaption(article.featured_image_caption || "");
    setSeoTitle(article.seo_title || ""); setMetaDescription(article.meta_description || "");
    setSocialImage(article.social_image || ""); setScheduledFor(toLocalDateTimeInput(article.scheduled_for));
    setPublicationDate(toLocalDateTimeInput(article.published_at));
    setOriginalPublishedAt(article.published_at);
    setStatus(article.scheduled_for && new Date(article.scheduled_for).getTime() > Date.now() ? "scheduled" : article.status); setMessage("Editing saved newsroom article.");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function optimizeImageForUpload(file: File): Promise<File> {
    if (file.size < 300 * 1024 || typeof createImageBitmap === "undefined") return file;
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) { bitmap.close(); bitmap = null; return file; }
      context.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();
      bitmap = null;
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.82));
      if (!blob || blob.size >= file.size) return file;
      const baseName = file.name.includes(".") ? file.name.slice(0, file.name.lastIndexOf(".")) : file.name;
      return new File([blob], baseName + ".webp", { type: "image/webp", lastModified: file.lastModified });
    } catch {
      bitmap?.close();
      return file;
    }
  }

  async function uploadFileToR2(file: File, imageAlt?: string): Promise<string> {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error("Only JPEG, PNG and WebP images are allowed.");
    }
    if (file.size < 1 || file.size > 10 * 1024 * 1024) {
      throw new Error("Image must be between 1 byte and 10 MB.");
    }
    const uploadFile = await optimizeImageForUpload(file);
    const signResponse = await fetch("/api/admin/media/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: uploadFile.name,
        contentType: uploadFile.type,
        size: uploadFile.size,
      }),
    });
    const signResult = await signResponse.json();
    if (!signResponse.ok) throw new Error(signResult.error || "Could not prepare the image upload.");

    const uploadResponse = await fetch(signResult.uploadUrl, {
      method: "PUT",
      headers: signResult.headers,
      body: uploadFile,
    });
    if (!uploadResponse.ok) {
      throw new Error("Cloudflare R2 rejected the image upload. Please check the bucket CORS configuration and try again.");
    }

    const baseName = uploadFile.name.includes(".") ? uploadFile.name.slice(0, uploadFile.name.lastIndexOf(".")) : uploadFile.name;
    const completeResponse = await fetch("/api/admin/media/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filePath: signResult.filePath,
        altText: imageAlt?.trim() || title.trim() || baseName.replace(/[_-]+/g, " "),
      }),
    });
    const completeResult = await completeResponse.json();
    if (!completeResponse.ok) throw new Error(completeResult.error || "The uploaded image could not be added to the media library.");
    return completeResult.public_url as string;
  }

  async function uploadImage(event: ChangeEvent<HTMLInputElement>, kind: "featured" | "social") {
    const file = event.target.files?.[0];
    if (!file) return;
    if (uploading || busy) {
      setMessage("Wait for the current newsroom operation to finish.");
      event.target.value = "";
      return;
    }

    setUploading(true);
    setMessage("Uploading image to Cloudflare R2…");
    try {
      const url = await uploadFileToR2(file, kind === "featured" ? (featuredImageAlt || title) : title);
      if (kind === "featured") { setFeaturedImage(url); if (!featuredImageAlt.trim()) setFeaturedImageAlt(title.trim()); }
      else setSocialImage(url);
      setMessage(kind === "featured" ? "Featured image uploaded successfully." : "Social image uploaded successfully.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Image upload failed. Please try again.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function uploadInlineImage(file: File): Promise<string | null> {
    if (uploading || busy) {
      setMessage("Wait for the current newsroom operation to finish.");
      return null;
    }
    setUploading(true);
    setMessage("Uploading inline image to Cloudflare R2…");
    try {
      const url = await uploadFileToR2(file, file.name);
      setMessage("Inline image uploaded. Add alt text and an optional caption.");
      return url;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Inline image upload failed. Please try again.");
      return null;
    } finally {
      setUploading(false);
    }
  }



  async function saveArticle(requestedStatus: ArticleStatus) {
    setBusy(true); setMessage("");
    const finalSlug = slug || makeSlug(title);
    if (!title.trim() || !finalSlug || !body.trim()) { setMessage("Headline, slug and article body are required."); setBusy(false); return; }
    if (requestedStatus === "scheduled" && !scheduledFor) { setMessage("Choose a date and time for scheduled publication."); setBusy(false); return; }
    const scheduledAt = requestedStatus === "scheduled" ? new Date(scheduledFor).toISOString() : null;
    const publishedAt = requestedStatus === "scheduled" ? scheduledAt
      : requestedStatus === "published" ? (publicationDate ? new Date(publicationDate).toISOString() : (originalPublishedAt || new Date().toISOString()))
      : originalPublishedAt;
    const payload = {
      title: title.trim(), slug: finalSlug.toLowerCase(), category, author: author.trim() || "Dweep Tulika",
      excerpt: excerpt.trim(), body_html: body, featured_image: featuredImage || null,
      featured_image_alt: featuredImage ? (featuredImageAlt.trim() || title.trim()) : null,
      featured_image_caption: featuredImage ? (featuredImageCaption.trim() || null) : null,
      seo_title: seoTitle.trim() || null, meta_description: metaDescription.trim() || excerpt.trim() || null,
      social_image: socialImage || null, status: requestedStatus, scheduled_for: scheduledAt, published_at: publishedAt,
    };
    try {
      const response = await fetch(editingId ? "/api/admin/articles/" + editingId : "/api/admin/articles", {
        method: editingId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) setMessage(result.error || "The article could not be saved.");
      else {
        setMessage(requestedStatus === "published" ? "Article published successfully."
          : requestedStatus === "scheduled" ? "Article scheduled successfully." : "Draft saved successfully.");
        resetEditor(); await loadArticles();
      }
    } catch { setMessage("The newsroom service could not be reached. Your article has not been confirmed as saved."); }
    finally { setBusy(false); }
  }



  async function submit(event: FormEvent) { event.preventDefault(); await saveArticle(editingId ? status : "draft"); }

  if (!sessionReady) return <main className="adminLogin"><p>Checking newsroom access…</p></main>;

  return (
    <main className="adminShell">
      <div className="adminTop">
        <div><div className="kicker">Dweep Tulika Newsroom</div><h1>Editorial Dashboard</h1><p>Authenticated publishing workspace for the digital edition.</p></div>
        <div className="adminHeaderActions"><Link className="adminBack" href="/admin/team">Manage Team</Link><Link className="adminBack" href="/">View Website</Link><Link className="adminBack" href="/admin/logout">Sign Out</Link></div>
      </div>

      <nav className="adminTabs" role="tablist" aria-label="Editorial dashboard sections">
        <button type="button" role="tab" aria-selected={activeTab === "write"} className={activeTab === "write" ? "adminTabButton isActive" : "adminTabButton"} onClick={() => setActiveTab("write")}>Write and publish</button>
        <button type="button" role="tab" aria-selected={activeTab === "ads"} className={activeTab === "ads" ? "adminTabButton isActive" : "adminTabButton"} onClick={() => setActiveTab("ads")}>Advertisement Control Panel</button>
        <button type="button" role="tab" aria-selected={activeTab === "stories"} className={activeTab === "stories" ? "adminTabButton isActive" : "adminTabButton"} onClick={() => setActiveTab("stories")}>Drafts &amp; published stories</button>
      </nav>

      {activeTab === "write" && (
      <section className="adminEditor">
        <div className="adminEditorHead"><div><div className="adminLabel">{editingId ? "Edit Article" : "New Article"}</div><h2>{editingId ? "Update newsroom story" : "Write and publish"}</h2></div><span className="adminStatus">{status}</span></div>
        <form onSubmit={submit}>
          <label>Headline<input required value={title} onChange={e => { setTitle(e.target.value); if (!slug) setSlug(makeSlug(e.target.value)); }} placeholder="Enter the news headline" /></label>
          <label>Slug<input required value={slug} onChange={e => setSlug(makeSlug(e.target.value))} placeholder="article-url-slug" /></label>
          <div className="adminFormGrid">
            <label>Category<select value={category} onChange={e => setCategory(e.target.value)}>{categories.map(item => <option key={item}>{item}</option>)}</select></label>
            <label>Author<input value={author} onChange={e => setAuthor(e.target.value)} /></label>
          </div>
          <label>Excerpt / summary<textarea rows={3} value={excerpt} onChange={e => setExcerpt(e.target.value)} placeholder="Short summary for cards and search engines" /></label>
          <div className="adminFormGrid">
            <label>SEO title<input value={seoTitle} onChange={e => setSeoTitle(e.target.value)} placeholder="Optional search-result title" /></label>
            <label>Meta description<input value={metaDescription} onChange={e => setMetaDescription(e.target.value)} placeholder="Optional meta description" /></label>
          </div>
          <div className="adminFormGrid">
            <label>Featured image
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => uploadImage(e, "featured")} disabled={uploading || busy} />
            </label>
            <label>Social image
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => uploadImage(e, "social")} disabled={uploading || busy} />
            </label>
          </div>
          <div className="adminFormGrid">
            <label>Or use an existing featured image URL
              <input type="url" value={featuredImage} onChange={e => setFeaturedImage(e.target.value)} placeholder="https://media.dweeptulika.in/..." />
            </label>
            <label>Or use an existing social image URL
              <input type="url" value={socialImage} onChange={e => setSocialImage(e.target.value)} placeholder="https://media.dweeptulika.in/..." />
            </label>
          </div>
          <div className="adminFormGrid">
            <label>Featured image alt text<input maxLength={250} value={featuredImageAlt} onChange={e => setFeaturedImageAlt(e.target.value)} placeholder="Describe what is visible in the photograph" /></label>
            <label>Featured image caption<input maxLength={300} value={featuredImageCaption} onChange={e => setFeaturedImageCaption(e.target.value)} placeholder="Optional caption shown below the image" /></label>
          </div>
          <p className="adminNote">JPEG, PNG and WebP images up to 10 MB are resized to 1,920 pixels and compressed in your browser to WebP when that reduces file size. Uploads are stored in Cloudflare R2.</p>
          {featuredImage && (body.includes(featuredImage)
            ? <div className="adminNote">The featured image is already embedded in the article body, so its duplicate preview is hidden. The featured-image metadata is preserved. <button type="button" onClick={() => setFeaturedImage("")}>Remove featured image</button></div>
            : <div className="adminImagePreview"><img src={featuredImage} alt="Selected featured image" /><button type="button" onClick={() => setFeaturedImage("")}>Remove featured image</button></div>)}
          {socialImage && <div className="adminImagePreview"><img src={socialImage} alt="Selected social image" /><button type="button" onClick={() => setSocialImage("")}>Remove social image</button></div>}
          <label>Article body
            <RichTextEditor value={body} onChange={setBody} onUploadImage={uploadInlineImage} />
          </label>
          <div className="adminFormGrid">
            <label>Publication date &amp; time<input type="datetime-local" value={publicationDate} onChange={e => setPublicationDate(e.target.value)} /><small>Use this to preserve or set the original publication date for backdated stories.</small></label>
            <label>Schedule date &amp; time<input type="datetime-local" value={scheduledFor} onChange={e => setScheduledFor(e.target.value)} /></label>
          </div>
          <div className="adminFormGrid">
            <label>Publishing status<select value={status} onChange={e => setStatus(e.target.value as ArticleStatus)}><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="published">Published</option></select></label>
          </div>
          {message && <p className="adminMessage">{message}</p>}
          <div className="adminActions">
            <button type="submit" disabled={busy || uploading}>{busy ? "Saving…" : editingId ? "Save Changes" : "Save Draft"}</button>
            <button type="button" disabled={busy || uploading} onClick={() => void saveArticle(status === "draft" ? "published" : status)}>{busy ? "Working…" : status === "scheduled" ? "Schedule Article" : "Publish"}</button>
            {editingId && <button type="button" disabled={busy || uploading} onClick={resetEditor}>Cancel Edit</button>}
          </div>
          <p className="adminNote">Published URLs retain the newsroom date/slug format. Media is stored in the Dweep Tulika newsroom library.</p>
        </form>
      </section>
      )}

      {activeTab === "ads" && <AdvertisementPanel />}

      {activeTab === "stories" && <>
      <section className="adminEditor">
        <div className="adminEditorHead"><div><div className="adminLabel">Newsroom Library</div><h2>Drafts &amp; published stories</h2></div></div>
        <div className="adminLibraryControls">
          <label>Search articles<input type="search" value={librarySearch} onChange={e => { setLibrarySearch(e.target.value); setLibraryPage(1); setLegacyPage(1); }} placeholder="Headline, keyword, slug, author…" /></label>
          <div className="adminFormGrid">
            <label>Status<select value={libraryStatus} onChange={e => { setLibraryStatus(e.target.value as "all" | ArticleStatus); setLibraryPage(1); setLegacyPage(1); }}><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option><option value="scheduled">Scheduled</option></select></label>
            <label>Source<select value={librarySource} onChange={e => { setLibrarySource(e.target.value as "all" | "newsroom" | "blogger"); setLibraryPage(1); setLegacyPage(1); }}><option value="all">All sources</option><option value="newsroom">Newsroom</option><option value="blogger">Legacy Blogger</option></select></label>
            <label>Category / Blogger label<select value={libraryCategory} onChange={e => { setLibraryCategory(e.target.value); setLibraryPage(1); setLegacyPage(1); }}><option value="all">All categories</option>{Array.from(new Set([...articles.map(article => article.category), ...legacyArticles.map(article => article.category), ...legacyArticles.flatMap(article => article.labels)])).sort().map(item => <option key={item} value={item}>{item}</option>)}</select></label>
            <label>Sort by<select value={librarySort} onChange={e => { setLibrarySort(e.target.value as "updated" | "published" | "title"); setLibraryPage(1); }}><option value="updated">Recently updated</option><option value="published">Publication date</option><option value="title">Headline A–Z</option></select></label>
          </div>
          <p className="adminNote">{filteredArticles.length} article{filteredArticles.length === 1 ? "" : "s"} found · Showing page {Math.min(libraryPage, libraryPageCount)} of {libraryPageCount}</p>
        </div>
        <div className="adminStoryList">
          {pagedArticles.map(article => (
            <article className="adminStoryRow" key={article.id}>
              <div><span className="adminStatus">{article.scheduled_for && new Date(article.scheduled_for).getTime() > Date.now() ? "scheduled" : article.status}</span><h3>{article.title}</h3><p>{article.category} · {article.published_at ? "Published " : "Updated "}{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(article.published_at || article.updated_at))}</p></div>
              <button type="button" onClick={() => editArticle(article)}>Edit</button>
            </article>
          ))}
          {articlesLoading && <p className="adminNote" role="status">Loading newsroom articles…</p>}
          {!articlesLoading && articleLoadError && <div className="adminNote" role="alert"><p>Newsroom articles could not be loaded. This is a loading error, not an empty library.</p><p>{articleLoadError}</p><button type="button" onClick={() => void loadArticles()}>Retry loading articles</button></div>}
          {!articlesLoading && !articleLoadError && articles.length === 0 && <p className="adminNote">No newsroom articles yet.</p>}
          {!articlesLoading && !articleLoadError && articles.length > 0 && filteredArticles.length === 0 && <p className="adminNote">No articles match these filters. Try a different keyword or clear the filters.</p>}
        </div>
        {filteredArticles.length > libraryPageSize && <div className="adminActions">
          <button type="button" disabled={libraryPage <= 1} onClick={() => setLibraryPage(page => Math.max(1, page - 1))}>Previous</button>
          <button type="button" disabled={libraryPage >= libraryPageCount} onClick={() => setLibraryPage(page => Math.min(libraryPageCount, page + 1))}>Next</button>
        </div>}
      </section>

      <section className="adminEditor">
        <div className="adminEditorHead"><div><div className="adminLabel">Legacy Archive</div><h2>Blogger stories</h2></div><span className="adminStatus">Legacy source</span></div>
        <p className="adminNote">These stories are read from the original archive. Viewing or searching does not modify them. Use “Adopt &amp; Edit” only when you want to create a newsroom-managed copy while retaining the original public URL.</p>
        {adoptionDisabledForPreview && <p className="adminNote">Preview safety is enabled: adoption is disabled on Vercel preview domains because this project shares production Supabase settings.</p>}
        <div className="adminStoryList">
          {pagedLegacyArticles.map(legacy => (
            <article className="adminStoryRow" key={"legacy-" + legacy.id}>
              <div><span className="adminStatus">blogger</span><h3>{legacy.title}</h3><p>{legacy.category}{legacy.labels.length ? ` · Labels: ${legacy.labels.join(", ")}` : ""} · {legacy.publicPath} · {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(legacy.publishedAt))}</p></div>
              <button type="button" disabled={busy || adoptionDisabledForPreview} onClick={() => void adoptLegacyArticle(legacy)}>Adopt &amp; Edit</button>
            </article>
          ))}
          {legacyLoadError && <p className="adminNote">The legacy archive could not be loaded. Refresh the page to retry; newsroom stories remain available.</p>}
          {!legacyLoadError && filteredLegacyArticles.length === 0 && <p className="adminNote">No legacy stories match these filters, or all matching stories have already been adopted.</p>}
        </div>
        {filteredLegacyArticles.length > legacyPageSize && <div className="adminActions">
          <button type="button" disabled={legacyPage <= 1} onClick={() => setLegacyPage(page => Math.max(1, page - 1))}>Previous</button>
          <span>Page {Math.min(legacyPage, legacyPageCount)} of {legacyPageCount} · {filteredLegacyArticles.length} legacy stories</span>
          <button type="button" disabled={legacyPage >= legacyPageCount} onClick={() => setLegacyPage(page => Math.min(legacyPageCount, page + 1))}>Next</button>
        </div>}
      </section>
      </>}
    </main>
  );
}
