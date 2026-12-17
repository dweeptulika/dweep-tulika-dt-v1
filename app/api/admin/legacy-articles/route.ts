import { NextRequest,NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireEditor } from "@/lib/auth/authorization";
import { liveArticles,articleImage,articleSlug,canonicalCategory } from "@/lib/data";
function normalizePath(v:string){try{return new URL(v,"https://dweeptulika.in").pathname.replace(/\/+$/,"")||"/";}catch{return (v.startsWith("/")?v:"/"+v).replace(/\/+$/,"")||"/";}}
function summary(a:(typeof liveArticles)[number]){return {id:String(a.id),title:a.title,slug:articleSlug(a),publicPath:a.filename,category:canonicalCategory(a.labels,a.title),author:a.author||"Dweep Tulika",excerpt:a.description||"",featuredImage:articleImage(a),publishedAt:a.published,updatedAt:a.updated||a.published,labels:a.labels};}
export async function GET(request:NextRequest){
 const {response,supabase}=await requireEditor();if(response)return response;
 const path=request.nextUrl.searchParams.get("path");
 if(path){const a=liveArticles.find(x=>normalizePath(x.filename)===normalizePath(path));if(!a)return NextResponse.json({error:"Legacy story not found"},{status:404});return NextResponse.json({...summary(a),bodyHtml:a.html},{headers:{"Cache-Control":"private, no-store"}});}
 return NextResponse.json(liveArticles.map(summary).sort((a,b)=>Date.parse(b.updatedAt||b.publishedAt)-Date.parse(a.updatedAt||a.publishedAt)),{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(request:NextRequest){
 const {actor,response,supabase}=await requireEditor();if(response||!actor)return response;
 const input=await request.json() as {publicPath?:string},path=input.publicPath?.trim();
 if(!path)return NextResponse.json({error:"A legacy article path is required."},{status:400});
 const a=liveArticles.find(x=>normalizePath(x.filename)===normalizePath(path));if(!a)return NextResponse.json({error:"Legacy story not found."},{status:404});
 const publishedAt=new Date(a.published);if(!Number.isFinite(publishedAt.getTime()))return NextResponse.json({error:"The legacy story has no valid publication date."},{status:400});
 try{
  const {data:exists,error:existsError}=await supabase.from("articles").select("id").eq("public_path",a.filename).maybeSingle();
  if(existsError)throw existsError;
  if(exists)return NextResponse.json({error:"This Blogger story has already been adopted."},{status:409});
  const {data:row,error:insertError}=await supabase.from("articles").insert({
   id:randomUUID(),title:a.title,slug:articleSlug(a),category:canonicalCategory(a.labels,a.title),source:"blogger",
   legacy_id:String(a.id),legacy_url:a.filename,public_path:a.filename,author:a.author||"Dweep Tulika",
   excerpt:a.description||"",body_html:a.html||"",featured_image:articleImage(a),seo_title:a.title,
   meta_description:a.description||null,status:"published",published_at:publishedAt.toISOString(),
   created_by:actor.id,updated_by:actor.id,
  }).select("id,title,slug,category,author,excerpt,body_html,featured_image,seo_title,meta_description,social_image,status,scheduled_for,published_at,updated_at").single();
  if(insertError)throw insertError;
  return NextResponse.json(row,{status:201});
 }catch(e){if((e as {code?:string}).code==="23505")return NextResponse.json({error:"This Blogger story or slug has already been adopted."},{status:409});console.error("Legacy Blogger adoption failed",e);return NextResponse.json({error:"The legacy story could not be adopted."},{status:500});}
}
