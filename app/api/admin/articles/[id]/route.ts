import { NextRequest,NextResponse } from "next/server";
import { requireEditor } from "@/lib/auth/authorization";
import { revalidatePath, revalidateTag } from "next/cache";
type Input={title?:string;slug?:string;category?:string;author?:string;excerpt?:string;body_html?:string;featured_image?:string|null;featured_image_alt?:string|null;featured_image_caption?:string|null;seo_title?:string|null;meta_description?:string|null;social_image?:string|null;status?:"draft"|"published"|"scheduled";scheduled_for?:string|null;published_at?:string|null};
const fields="id,title,slug,category,source,public_path,author,excerpt,body_html,featured_image,featured_image_alt,featured_image_caption,seo_title,meta_description,social_image,status,scheduled_for,published_at,updated_at";
function iso(v?:string|null){if(!v)return null;const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():null;}
function revalidateEditorialPages(article:{slug:string;category:string;public_path?:string|null;published_at?:string|Date|null}){
 revalidateTag("published-newsroom-articles", { expire: 0 });
 for(const path of ["/","/archive","/sitemap.xml","/news-sitemap.xml"])revalidatePath(path);
 revalidatePath("/category/[category]","page");
 const date=article.published_at?new Date(article.published_at):new Date();
 const path=article.public_path||`/${date.getUTCFullYear()}/${String(date.getUTCMonth()+1).padStart(2,"0")}/${article.slug}.html`;
 revalidatePath(path);
}
export async function PATCH(request:NextRequest,context:{params:Promise<{id:string}>}){
 const {actor,response,supabase}=await requireEditor();if(response||!actor)return response;
 const {id}=await context.params,input=await request.json() as Input;
 const title=input.title?.trim()||"",slug=input.slug?.trim().toLowerCase()||"",status=input.status||"draft";
 if(!title||title.length>300||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))return NextResponse.json({error:"Headline and valid URL slug are required."},{status:400});
 if(!["draft","published","scheduled"].includes(status))return NextResponse.json({error:"Invalid publishing status."},{status:400});
 if(!(input.body_html||"").trim())return NextResponse.json({error:"Article body is required."},{status:400});
 const scheduledAt=status==="scheduled"?iso(input.scheduled_for):null;
 if(status==="scheduled"&&!scheduledAt)return NextResponse.json({error:"A valid schedule date and time is required."},{status:400});
 const publishedAt=status==="scheduled"?scheduledAt:status==="published"?(iso(input.published_at)||new Date().toISOString()):iso(input.published_at);
 try{
  const {data:row,error:updateError}=await supabase.from("articles").update({
   title,slug,category:input.category?.trim()||"Andaman News",author:input.author?.trim()||"Dweep Tulika",
   excerpt:input.excerpt?.trim()||"",body_html:input.body_html!,featured_image:input.featured_image||null,
   featured_image_alt:input.featured_image?(input.featured_image_alt?.trim()||title):null,
   featured_image_caption:input.featured_image_caption?.trim()||null,seo_title:input.seo_title?.trim()||null,
   meta_description:input.meta_description?.trim()||input.excerpt?.trim()||null,social_image:input.social_image||null,
   status,scheduled_for:scheduledAt,published_at:publishedAt,updated_by:actor.id,
  }).eq("id",id).select(fields).maybeSingle();
  if(updateError)throw updateError;
  if(!row)return NextResponse.json({error:"Article not found."},{status:404});
  revalidateEditorialPages(row);return NextResponse.json(row);
 }catch(e){if((e as {code?:string}).code==="23505")return NextResponse.json({error:"That article slug is already in use."},{status:409});console.error("Supabase article update failed",e);return NextResponse.json({error:"Could not update the article."},{status:500});}
}
