# Dweep Tulika recovery plan: Supabase + R2

## Safety boundary

This branch is a recovery candidate only. Production remains unchanged. Do not merge this branch or change Production environment variables until data reconciliation, Preview verification, authentication approval, and a rollback rehearsal are complete. Do not delete Supabase objects, R2 objects, Neon branches, or database rows during recovery.

## Verified media inventory (2026-12-15)

- Supabase Storage bucket `news-media`: 258 objects.
- Cloudflare R2 bucket `dweep-tulika-media`: 378 objects, approximately 599.8 MB.
- All 258 Supabase source objects have matching R2 object keys and sizes; the earlier reconciliation also verified matching ETags.
- R2 has 120 additional objects not present in the Supabase Storage inventory: 118 under `articles/` and 2 under `preview/`. Their keys/timestamps place them in the later upload period, but their Neon metadata rows must still be reconciled when Neon compute is available.
- R2 object prefixes currently include 370 article objects, 5 team objects, 1 advertisement object, and 2 preview objects.
- All 378 listed R2 objects have a one-year immutable Cache-Control policy.
- Six Supabase Storage objects have no matching `public.media` row; the project migration inventory identifies these as one advertisement image and five team images. They must remain preserved and their record references must be checked.
- Current Supabase image-reference audit: 134 featured-image references, 6 social-image references, 40 article-body image references, 1 advertisement image reference, and 5 team image references; zero references point to a missing object in the Supabase Storage bucket. All corresponding source objects are present in R2.
- R2 custom domain `media.dweeptulika.in` is enabled with active SSL and ownership. Zone cache level is `aggressive`, Development Mode is off, and there are no Page Rules. Live `CF-Cache-Status: HIT` has not yet been independently measured.
- No media object is deleted by this recovery work.

## Data baseline and outstanding reconciliation

The migration notes record that 136 articles, 1 advertisement, 7 categories, 25 article-category links, 7 team members, 2 editorial profiles, and 252 media metadata rows were copied from Supabase to Neon on 2026-11-15, with article-row and article-HTML hashes matching at that point.

The current Supabase table inventory is: articles 136 (135 published, 1 draft), media metadata 252, advertisements 1 (0 currently active to anonymous readers), categories 7, article-category links 25, article redirects 0, team members 7, and editorial profiles 2; Supabase Auth contains 3 users, of whom 2 have editorial profiles. That historical parity does not prove current parity. Neon-era edits, new articles, media records, scheduled posts, and metadata created after that date must be exported and compared before Supabase can become the live database. Neon compute is currently restricted after the free network-transfer allowance was exceeded; do not wake Production compute to attempt reads. Reconcile the Neon database after its quota resets or after a verified export becomes available.

## Target runtime design

- Supabase: relational newsroom data and (subject to explicit approval) existing Supabase Auth identities.
- Cloudflare R2: all public newsroom image delivery and new image uploads.
- Neon: retain as an untouched recovery copy until reconciliation and rollback are complete.
- Public pages: use cached summary queries that omit `body_html`; fetch the full HTML for one article only on its detail page.
- Cache article listings for 10 minutes and article details for 15 minutes. Based on the current 135 published rows, the lean listing payload is about 125 KB and the full 135-row payload is about 1.07 MB. If every article detail were fetched once per 15-minute window for a full month and the listing refreshed every 10 minutes, the conservative estimate is about 3.63 GB of uncached egress; actual usage should be lower because only accessed article keys revalidate. This leaves about 1.37 GB of the 5 GB uncached allowance for other traffic under that stress scenario. Invalidate tagged caches after editorial changes; invalidate tagged caches after editorial changes. Cache advertisements for 5 minutes and team profiles for 10 minutes.
- Rewrite only the exact legacy Supabase public Storage URL prefix to the same object key on `https://media.dweeptulika.in` at read/render time. Do not rewrite unrelated external URLs or modify database rows as part of public rendering.
- Preserve existing R2 object keys and one-year immutable cache headers.

## Quota model

- Supabase Free: 5 GB uncached egress + 5 GB cached egress per organization/month; 500 MB database size and 1 GB file storage per project. The last reported cached-egress reading was 13.945 GB against 5 GB; current month-to-date egress was not available through the project connector.
- Cloudflare R2 Standard Free: 10 GB-month storage, 1 million Class A operations, 10 million Class B operations, and free internet egress.
- Neon Free: 5 GB public network transfer per project/month. The inspected project recorded approximately 5.705 GB for the current period, above the allowance.

The current R2 inventory uses approximately 0.60 GB of its 10 GB-month allowance (about 6%), leaving roughly 9.4 GB of headroom. At the current average object size (about 1.59 MB), that is approximately 5,900 additional objects before the 10 GB storage limit, assuming the same average size. This is storage headroom, not an unlimited object-operation allowance.

## Operating guardrails

- Supabase uncached egress: target below 3.5 GB/month; investigate at 3.5 GB and reduce nonessential queries/increase cache windows before 4.25 GB.
- Supabase cached egress: target below 1 GB/month after all public image URLs are served from R2; investigate any sustained increase because it may indicate remaining Supabase Storage delivery.
- R2 storage: warning at 8 GB; stop adding duplicate variants and review image sizes before 9 GB.
- R2 Class A and Class B operations: warning at 80% of the free monthly allowances (800,000 Class A operations and 8 million Class B operations).
- Do not send production traffic back to Neon while its transfer quota is exhausted; keep it untouched until the data export/reconciliation plan is approved.

## Image-quality strategy

- The deployed upload code currently attempts a 1,920-pixel maximum WebP at quality 82 for large images when the result is smaller. It does not retain a separate original file.
- The current 378-object R2 inventory contains 193 objects larger than 1 MB and 80 larger than 3 MB; the largest is about 5.12 MB. This is a performance opportunity, not a reason to destructively recompress the archive.
- Before changing the upload pipeline or batch-processing existing objects, test representative press photographs, faces, banners, and text-heavy graphics. For newspaper print use, preserve a high-resolution original or archive copy; a 1,920-pixel web image should not be treated as the print master.
- Any optimized derivatives must use new R2 keys and be tested before public references are switched. Keep original R2 objects untouched.

## Supabase row-level security check

- Current Supabase policies allow anonymous reads of published articles, active advertisements, and active team members.
- The public article policy does not currently allow due scheduled articles. There are no scheduled rows in the inspected Supabase dataset at present (135 published, 1 draft), but the newsroom query supports scheduled publishing. A policy-only migration is included at `supabase/migrations/20261215_allow_due_scheduled_articles_public_read.sql`; it is not applied to the live project.

## Authentication and newsroom API recovery (implemented on this branch)

- The newsroom login, logout, password reset, server authorization helper, and Next.js proxy now use Supabase Auth with cookie-backed `@supabase/ssr` sessions.
- The two existing editorial profile UUIDs match two confirmed Supabase Auth user UUIDs. The remaining Auth user has no editorial profile and is denied newsroom access by the authorization helper.
- Read-only RLS impersonation checks (transaction rolled back) confirmed that both the admin and editor identity can read their own profile, articles, advertisements, and media rows. The team API still requires the admin role in application authorization and is additionally restricted by the team table's admin-only RLS policy.
- Article, advertisement, team-member, legacy article adoption, and media-registration admin APIs now use the cookie-authenticated Supabase client; no admin API on this branch should require Neon SQL for those operations.
- Existing passwords were not read or changed. The password-reset flow uses Supabase's reset email and PKCE callback; the project's allowed redirect URL list still needs to be verified for the Production domain before cutover. No reset email has been sent during development.
- The `@neondatabase/auth` package remains in package dependencies for now, but its handler route and active login integrations have been removed from this branch. It can be removed with a lockfile regeneration in a later cleanup after recovery is proven.

## Required gates before Production

1. Reconcile all R2 objects with Neon media rows and every article, advertisement, and team image reference.
2. Export Neon data and compare it against Supabase by primary key and content hash; report new, changed, missing, and conflicting rows.
3. Obtain explicit approval before applying any Neon-to-Supabase data changes.
4. Finish Supabase Auth/admin CRUD recovery only after the user explicitly approves the login provider change.
5. Verify public page parity, every image URL, article publishing/scheduling, role permissions, media upload registration, and rollback in Preview.
6. Confirm current Supabase egress usage and R2 storage/operation headroom before any cutover.
7. Obtain explicit approval for the Production cutover. Keep the Neon project and original Supabase Storage objects intact afterward until the rollback window is closed.
