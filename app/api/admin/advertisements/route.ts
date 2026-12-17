import { NextRequest,NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { revalidateTag } from "next/cache";
import { rewriteSupabaseStorageUrl } from "@/lib/media/public-url";
import { requireEditor } from "@/lib/auth/authorization";
type Input={name?:string;advertiser?:string;image_url?:string;target_url?:string|null;placement?:"homepage"|"article"|"sidebar";active?:boolean;starts_at?:string|null;ends_at?:string|null};
const fields="id,name,advertiser,image_url,target_url,placement,active,starts_at,ends_at,created_at,updated_at";
function iso(v?:string|null){if(!v)return null;const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():null;}
function validUrl(v?:string|null){if(!v)return false;try{const u=new URL(v);return u.protocol==="https:"||u.protocol==="http:";}catch{return false;}}
export async function GET(){const {response,supabase}=await requireEditor();if(response)return response;type AdvertisementRow = { [column: string]: unknown; image_url: string | null };const {data:rows,error}=await supabase.from("advertisements").select(fields).order("created_at",{ascending:false});if(error){console.error("Supabase advertisement list failed",error);return NextResponse.json({error:"Could not load advertisements."},{status:503});}return NextResponse.json((rows||[]).map((row) => ({ ...row, image_url: rewriteSupabaseStorageUrl(row.image_url) })),{headers:{"Cache-Control":"private, no-store"}});}
export async function POST(request:NextRequest){
 const {actor,response,supabase}=await requireEditor();if(response||!actor)return response;
 const input=await request.json() as Input;if(!input.name?.trim()||!validUrl(input.image_url))return NextResponse.json({error:"Advertisement name and a valid image URL are required."},{status:400});
 const placement=input.placement||"homepage";if(!["homepage","article","sidebar"].includes(placement))return NextResponse.json({error:"Invalid advertisement placement."},{status:400});
 const starts=iso(input.starts_at),ends=iso(input.ends_at);if((input.starts_at&&!starts)||(input.ends_at&&!ends))return NextResponse.json({error:"Invalid advertisement date."},{status:400});
 if(starts&&ends&&new Date(ends)<=new Date(starts))return NextResponse.json({error:"End time must be after start time."},{status:400});
 if(input.target_url&&!validUrl(input.target_url))return NextResponse.json({error:"The click destination must be a valid HTTP or HTTPS URL."},{status:400});
 const {data:row,error:insertError}=await supabase.from("advertisements").insert({id:randomUUID(),name:input.name.trim(),advertiser:input.advertiser?.trim()||"",image_url:input.image_url,target_url:input.target_url?.trim()||null,placement,active:input.active??true,starts_at:starts,ends_at:ends,created_by:actor.id,updated_by:actor.id}).select(fields).single();if(insertError){console.error("Supabase advertisement insert failed",insertError);return NextResponse.json({error:"Could not save the advertisement."},{status:insertError.code==="23505"?409:500});}revalidateTag("advertisements",{expire:0});
 return NextResponse.json(row,{status:201});
}
