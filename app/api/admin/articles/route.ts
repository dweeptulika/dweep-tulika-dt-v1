import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireEditor } from "@/lib/auth/authorization";
import { revalidatePath, revalidateTag } from "next/cache";
import { rewriteSupabaseStorageUrl, rewriteSupabaseStorageUrlsInHtml } from "@/lib/media/public-url";
type ArticleStatus="draft"|"published"|"scheduled";
type ArticleInput={title?:string;slug?:string;category?:string;author?:string;excerpt?:string;body_html?:string;featured_image?:string|null;featured_image_alt?:string|null;featured_image_caption?:string|null;seo_title?:string|null;meta_description?:string|null;social_image?:string|null;status?:ArticleStatus;scheduled_for?:string|null;published_at?:string|null};
const fields="id,title,slug,category,source,public_path,author,excerpt,body_html,featured_image,featured_image_alt,featured_image_caption,seo_title,meta_description,social_image,status,scheduled_for,published_at,updated_at";
function validDate(value?:string|null){if(!value)return null;const d=new Date(value);return Number.isFinite(d.getTime())?d.toISOString():null;}
function revalidateEditorialPages(article:{slug:string;category:string;public_path?:string|null;published_at?:string|Date|null}){
 revalidateTag("published-newsroom-articles", { expire: 0 });
 for(const path of ["/","/archive","/sitemap.xml","/news-sitemap.xml"])revalidatePath(path);
 revalidatePath("/category/[category]","page");
 const date=article.published_at?new Date(article.published_at):new Date();
 const path=article.public_path||`/${date.getUTCFullYear()}/${String(date.getUTCMonth()+1).padStart(2,"0")}/${article.slug}.html`;
 revalidatePath(path);
}
function validate(input:ArticleInput){
 const title=input.title?.trim()||"",slug=input.slug?.trim().toLowerCase()||"",status=input.status||"draft";
 if(!title||title.length>300)return "Headline is required and must be 300 characters or fewer.";
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length>220)return "A valid URL slug is required.";
 if(!(input.body_html||"").trim())return "Article body is required.";
 if(!["draft","published","scheduled"].includes(status))return "Invalid publishing status.";
 if(status==="scheduled"&&!validDate(input.scheduled_for))return "A valid schedule date and time is required.";
 return null;
}
export async function GET(){
 const {response,supabase}=await requireEditor();if(response)return response;
 type ArticleAdminRow = { [column: string]: unknown; featured_image: string | null; social_image: string | null; body_html: string | null };
 const {data:rows,error}=await supabase.from("articles").select(fields).order("updated_at",{ascending:false});
 if(error){console.error("Supabase article list failed",error);return NextResponse.json({error:"Could not load newsroom articles."},{status:503});}
 return NextResponse.json((rows||[]).map((row) => ({ ...row, featured_image: rewriteSupabaseStorageUrl(row.featured_image), social_image: rewriteSupabaseStorageUrl(row.social_image), body_html: rewriteSupabaseStorageUrlsInHtml(row.body_html || "") })),{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(request:NextRequest){
 const {actor,response,supabase}=await requireEditor();if(response||!actor)return response;
 const input=await request.json() as ArticleInput;const error=validate(input);
 if(error)return NextResponse.json({error},{status:400});
 const status=input.status||"draft",scheduledAt=status==="scheduled"?validDate(input.scheduled_for):null;
 const publishedAt=status==="published"?(validDate(input.published_at)||new Date().toISOString()):scheduledAt;
 try{
  const {data:row,error:insertError}=await supabase.from("articles").insert({
   id:randomUUID(),title:input.title!.trim(),slug:input.slug!.trim().toLowerCase(),category:input.category?.trim()||"Andaman News",
   source:"newsroom",author:input.author?.trim()||"Dweep Tulika",excerpt:input.excerpt?.trim()||"",body_html:input.body_html!,
   featured_image:input.featured_image||null,featured_image_alt:input.featured_image?(input.featured_image_alt?.trim()||input.title!.trim()):null,
   featured_image_caption:input.featured_image_caption?.trim()||null,seo_title:input.seo_title?.trim()||null,
   meta_description:input.meta_description?.trim()||input.excerpt?.trim()||null,social_image:input.social_image||null,
   status,scheduled_for:scheduledAt,published_at:publishedAt,created_by:actor.id,updated_by:actor.id,
  }).select(fields).single();
  if(insertError)throw insertError;
  revalidateEditorialPages(row);
  return NextResponse.json(row,{status:201});
 }catch(e){if((e as {code?:string}).code==="23505")return NextResponse.json({error:"That article slug is already in use."},{status:409});console.error("Supabase article insert failed",e);return NextResponse.json({error:"Could not save the article."},{status:500});}
}
