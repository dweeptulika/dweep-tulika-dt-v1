import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { NextRequest, NextResponse } from "next/server";
import { requireEditor } from "@/lib/auth/authorization";
import { queryNeon } from "@/lib/backend/neon";
import {
  createR2Client,
  getNewsroomUploadPrefix,
  getR2Config,
  hasValidImageSignature,
  MAX_NEWSROOM_IMAGE_BYTES,
  NEWSROOM_IMAGE_TYPES,
  type NewsroomImageType,
} from "@/lib/media/r2";

export const runtime = "nodejs";

type CompleteRequest = {
  filePath?: string;
  altText?: string;
};

export async function POST(request: NextRequest) {
  const { actor, response } = await requireEditor();
  if (response || !actor) return response;

  let input: CompleteRequest;
  try {
    input = await request.json() as CompleteRequest;
  } catch {
    return NextResponse.json({ error: "Invalid upload confirmation." }, { status: 400 });
  }

  const filePath = typeof input.filePath === "string" ? input.filePath : "";
  const expectedPrefix = getNewsroomUploadPrefix();
  const relativePath = filePath.startsWith(expectedPrefix) ? filePath.slice(expectedPrefix.length) : "";
  if (!/^\d+-[0-9a-f-]{36}-[a-z0-9-]+\.(jpg|png|webp)$/.test(relativePath)) {
    return NextResponse.json({ error: "Invalid newsroom image path." }, { status: 400 });
  }
  const altText = typeof input.altText === "string" ? input.altText.trim().slice(0, 500) : "";

  let config: ReturnType<typeof getR2Config>;
  try {
    config = getR2Config();
  } catch (error) {
    if (error instanceof Error && error.message === "R2_UPLOAD_NOT_CONFIGURED") {
      return NextResponse.json({ error: "R2 image storage is not configured on this deployment." }, { status: 503 });
    }
    return NextResponse.json({ error: "R2 image storage is not configured correctly." }, { status: 503 });
  }

  const client = createR2Client(config);
  try {
    // Make completion idempotent. A retry must never delete an image that is
    // already registered and may already be referenced by a published story.
    const existing = await queryNeon<{
      id: string;
      file_path: string;
      public_url: string;
      alt_text: string | null;
      created_at: string | Date;
    }>(
      "select id,file_path,public_url,alt_text,created_at from public.media where file_path=$1 limit 1",
      [filePath],
    );
    if (existing[0]) {
      return NextResponse.json(existing[0], {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const head = await client.send(new HeadObjectCommand({ Bucket: config.bucketName, Key: filePath }));
    const contentType = head.ContentType as NewsroomImageType;
    if (!Object.prototype.hasOwnProperty.call(NEWSROOM_IMAGE_TYPES, contentType)) {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucketName, Key: filePath })).catch(() => undefined);
      return NextResponse.json({ error: "The uploaded file is not a supported image type." }, { status: 400 });
    }
    if (!head.ContentLength || head.ContentLength < 1 || head.ContentLength > MAX_NEWSROOM_IMAGE_BYTES) {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucketName, Key: filePath })).catch(() => undefined);
      return NextResponse.json({ error: "The uploaded image exceeds the 10 MB newsroom limit." }, { status: 400 });
    }

    const sample = await client.send(new GetObjectCommand({
      Bucket: config.bucketName,
      Key: filePath,
      Range: "bytes=0-11",
    }));
    if (!sample.Body) throw new Error("Could not verify the uploaded image.");
    const signature = new Uint8Array(await sample.Body.transformToByteArray());
    if (!hasValidImageSignature(contentType, signature)) {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucketName, Key: filePath })).catch(() => undefined);
      return NextResponse.json({ error: "The uploaded file contents do not match its image type." }, { status: 400 });
    }

    const publicUrl = `${config.publicBaseUrl}/${filePath.split("/").map(encodeURIComponent).join("/")}`;
    const rows = await queryNeon(
      "insert into public.media (id,file_path,public_url,alt_text,caption,uploaded_by) values ($1,$2,$3,$4,'',$5) returning id,file_path,public_url,alt_text,created_at",
      [randomUUID(), filePath, publicUrl, altText, actor.id],
    );
    return NextResponse.json(rows[0], { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "23505") {
      // A concurrent completion may have inserted the same path after the
      // idempotency check. Keep the R2 object; it may now be in use.
      return NextResponse.json({ error: "This image has already been added to the newsroom media library." }, { status: 409 });
    }
    // Do not delete an R2 object on a database/network failure. In particular,
    // Neon quota errors must not destroy an image that can be registered later.
    console.error("Could not verify or register newsroom R2 image", error);
    const databaseUnavailable = code === "53000" || code === "57P01" || Boolean(code?.startsWith("08"));
    return NextResponse.json({
      error: databaseUnavailable
        ? "The newsroom database is temporarily unavailable. The uploaded image has been retained in Cloudflare R2; retry registration later."
        : "The uploaded image could not be verified or registered. It has not been deleted from Cloudflare R2.",
    }, { status: databaseUnavailable ? 503 : 500 });
  }
}
