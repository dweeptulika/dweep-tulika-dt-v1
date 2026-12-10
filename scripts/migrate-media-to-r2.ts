import { createHash } from "node:crypto";
import { Pool } from "pg";
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";

type MediaRow = {
  id: string;
  file_path: string;
  public_url: string;
};

type VerifiedMedia = {
  row: MediaRow;
  url: string;
  bytes: number;
  sha256: string;
};

const apply = process.argv.includes("--apply");
const testSource = process.argv.includes("--test-source");
const allowedBranch = "main";
const supabaseHost = "zyqociykjtqgzzokpeck.supabase.co";
const supabasePublicPrefix = "/storage/v1/object/public/news-media/";
const supabasePattern = `https://${supabaseHost}${supabasePublicPrefix}%`;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function publicUrl(base: string, key: string): string {
  let normalizedBase = base;
  while (normalizedBase.endsWith("/")) normalizedBase = normalizedBase.slice(0, -1);
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  return `${normalizedBase}/${encodedKey}`;
}

function validateMediaRow(row: MediaRow): URL {
  if (!row.file_path || row.file_path.startsWith("/") || row.file_path.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error(`Refusing unsafe media file path: ${row.file_path}`);
  }

  const url = new URL(row.public_url);
  if (url.protocol !== "https:" || url.hostname !== supabaseHost || !url.pathname.startsWith(supabasePublicPrefix)) {
    throw new Error(`Refusing unexpected Supabase public media URL for ${row.file_path}`);
  }

  const sourceKey = decodeURIComponent(url.pathname.slice(supabasePublicPrefix.length));
  if (sourceKey !== row.file_path) {
    throw new Error(`Supabase URL path does not match media file_path for ${row.file_path}`);
  }
  return url;
}

async function downloadFromSupabase(row: MediaRow): Promise<{ bytes: Buffer; contentType: string }> {
  const url = validateMediaRow(row);
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(
      `Supabase public media download failed for ${row.file_path}: HTTP ${response.status} ${response.statusText}; ${detail}`,
    );
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) throw new Error(`Supabase returned an empty object for ${row.file_path}`);
  if (bytes.length > 10 * 1024 * 1024) {
    throw new Error(`Source object exceeds the configured 10 MB media limit: ${row.file_path}`);
  }

  const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
    throw new Error(`Unsupported source media type for ${row.file_path}: ${contentType || "unknown"}`);
  }
  return { bytes, contentType };
}

async function getPendingMedia(pool: Pool): Promise<MediaRow[]> {
  const { rows } = await pool.query<MediaRow>(
    `select id, file_path, public_url
       from public.media
      where public_url like $1
      order by file_path`,
    [supabasePattern],
  );
  return rows;
}

async function main() {
  if (apply && testSource) {
    throw new Error("Choose either --test-source or --apply, not both.");
  }
  if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_REF_NAME !== allowedBranch) {
    throw new Error(`This migration may only run from ${allowedBranch}.`);
  }

  const databaseUrl = required("NEON_MIGRATION_DATABASE_URL");
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 2,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
  });

  try {
    const rows = await getPendingMedia(pool);
    console.log(`Found ${rows.length} Supabase-hosted media records awaiting migration.`);

    if (!rows.length) {
      console.log("No Supabase-hosted media remain. Nothing to migrate.");
      return;
    }

    for (const row of rows) validateMediaRow(row);

    if (testSource) {
      const sample = rows[0];
      const downloaded = await downloadFromSupabase(sample);
      console.log(`SOURCE TEST SUCCESS: downloaded ${sample.file_path} (${downloaded.bytes.length} bytes; ${downloaded.contentType}).`);
      console.log("No R2 objects were uploaded and no database URLs were changed.");
      return;
    }

    if (!apply) {
      console.log("DRY RUN: no files uploaded and no database URLs changed.");
      console.log(`The migration would process ${rows.length} Supabase media objects and leave existing R2 objects untouched.`);
      return;
    }

    const accountId = required("R2_ACCOUNT_ID");
    const accessKeyId = required("R2_ACCESS_KEY_ID");
    const secretAccessKey = required("R2_SECRET_ACCESS_KEY");
    const bucket = required("R2_BUCKET_NAME");
    const base = required("R2_PUBLIC_BASE_URL");
    const baseUrl = new URL(base);
    if (baseUrl.protocol !== "https:" || baseUrl.hostname !== "media.dweeptulika.in") {
      throw new Error("R2_PUBLIC_BASE_URL must be https://media.dweeptulika.in.");
    }

    const s3 = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
    });

    const verified: VerifiedMedia[] = [];
    const concurrency = 4;
    for (let i = 0; i < rows.length; i += concurrency) {
      const batch = rows.slice(i, i + concurrency);
      const outcomes = await Promise.all(batch.map(async (row) => {
        const { bytes, contentType } = await downloadFromSupabase(row);
        const sha256 = createHash("sha256").update(bytes).digest("base64");

        await s3.send(new PutObjectCommand({
          Bucket: bucket,
          Key: row.file_path,
          Body: bytes,
          ContentLength: bytes.length,
          ContentType: contentType,
          CacheControl: "public, max-age=31536000, immutable",
        }));

        const head = await s3.send(new HeadObjectCommand({
          Bucket: bucket,
          Key: row.file_path,
          ChecksumMode: "ENABLED",
        }));
        if (head.ContentLength !== bytes.length) {
          throw new Error(`R2 size verification failed for ${row.file_path}`);
        }

        const downloaded = await s3.send(new GetObjectCommand({
          Bucket: bucket,
          Key: row.file_path,
        }));
        if (!downloaded.Body) throw new Error(`R2 read-back returned no body for ${row.file_path}`);
        const readBack = Buffer.from(await downloaded.Body.transformToByteArray());
        const readBackHash = createHash("sha256").update(readBack).digest("base64");
        if (readBack.length !== bytes.length || readBackHash !== sha256) {
          throw new Error(`R2 read-back checksum verification failed for ${row.file_path}`);
        }

        return { row, url: publicUrl(base, row.file_path), bytes: bytes.length, sha256 };
      }));

      for (const item of outcomes) {
        verified.push(item);
        console.log(`Verified ${verified.length}/${rows.length}: ${item.row.file_path} (${item.bytes} bytes)`);
      }
    }

    if (verified.length !== rows.length) {
      throw new Error("Not every object passed R2 verification; database URLs were not changed.");
    }

    const client = await pool.connect();
    try {
      await client.query("begin");
      for (const item of verified) {
        const oldUrl = item.row.public_url;
        const mediaUpdate = await client.query(
          "update public.media set public_url = $1 where id = $2 and public_url = $3",
          [item.url, item.row.id, oldUrl],
        );
        if (mediaUpdate.rowCount !== 1) {
          throw new Error(`Media record changed during migration; refusing to overwrite: ${item.row.file_path}`);
        }

        await client.query(
          `update public.articles
              set featured_image = replace(featured_image, $1, $2),
                  social_image = replace(social_image, $1, $2),
                  body_html = replace(body_html, $1, $2)
            where featured_image like '%' || $1 || '%'
               or social_image like '%' || $1 || '%'
               or body_html like '%' || $1 || '%'`,
          [oldUrl, item.url],
        );
        await client.query(
          "update public.advertisements set image_url = replace(image_url, $1, $2) where image_url like '%' || $1 || '%'",
          [oldUrl, item.url],
        );
        await client.query(
          "update public.team_members set image_url = replace(image_url, $1, $2) where image_url like '%' || $1 || '%'",
          [oldUrl, item.url],
        );
      }

      const remaining = await client.query(
        `select
           (select count(*) from public.media where public_url like $1) as media,
           (select count(*) from public.articles where featured_image like $1 or social_image like $1 or body_html like $1) as articles,
           (select count(*) from public.advertisements where image_url like $1) as advertisements,
           (select count(*) from public.team_members where image_url like $1) as team_members`,
        [supabasePattern],
      );
      const counts = remaining.rows[0] as Record<string, string>;
      const remainingTotal = Object.values(counts).reduce((sum, value) => sum + Number(value), 0);
      if (remainingTotal > 0) {
        throw new Error(`Migration left Supabase image references behind: ${JSON.stringify(counts)}`);
      }

      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }

    console.log(`SUCCESS: uploaded and checksum-verified ${verified.length} Supabase objects; updated Neon media, article, advertisement and team-member references.`);
    console.log("Existing R2 media was skipped. Supabase source objects were not deleted; rollback remains possible while the source bucket is retained.");
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("R2 media migration failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
