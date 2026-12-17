import { NextRequest,NextResponse } from "next/server";
import { requireEditor } from "@/lib/auth/authorization";
import { revalidateTag } from "next/cache";
type Input={name?:string;advertiser?:string;image_url?:string;target_url?:string|null;placement?:"homepage"|"article"|"sidebar";active?:boolean;starts_at?:string|null;ends_at?:string|null};
const fields="id,name,advertiser,image_url,target_url,placement,active,starts_at,ends_at,created_at,updated_at";
function iso(v?:string|null){if(!v)return null;const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():null;}
function validUrl(v?:string|null){if(!v)return false;try{const u=new URL(v);return u.protocol==="https:"||u.protocol==="http:";}catch{return false;}}
export async function PATCH(request:NextRequest,context:{params:Promise<{id:string}>}){
 const {actor,response,supabase}=await requireEditor();if(response||!actor)return response;const {id}=await context.params,input=await request.json() as Input;
 if(!input.name?.trim()||!validUrl(input.image_url))return NextResponse.json({error:"Advertisement name and a valid image URL are required."},{status:400});
 const placement=input.placement||"homepage";if(!["homepage","article","sidebar"].includes(placement))return NextResponse.json({error:"Invalid advertisement placement."},{status:400});
 const starts=iso(input.starts_at),ends=iso(input.ends_at);if((input.starts_at&&!starts)||(input.ends_at&&!ends))return NextResponse.json({error:"Invalid advertisement date."},{status:400});
 if(starts&&ends&&new Date(ends)<=new Date(starts))return NextResponse.json({error:"End time must be after start time."},{status:400});
 if(input.target_url&&!validUrl(input.target_url))return NextResponse.json({error:"The click destination must be a valid HTTP or HTTPS URL."},{status:400});
 const {data:row,error:updateError}=await supabase.from("advertisements").update({name:input.name.trim(),advertiser:input.advertiser?.trim()||"",image_url:input.image_url,target_url:input.target_url?.trim()||null,placement,active:input.active??true,starts_at:starts,ends_at:ends,updated_by:actor.id}).eq("id",id).select(fields).maybeSingle();if(updateError){console.error("Supabase advertisement update failed",updateError);return NextResponse.json({error:"Could not update advertisement."},{status:updateError.code==="23505"?409:500});}
 if(!row)return NextResponse.json({error:"Advertisement not found."},{status:404});revalidateTag("advertisements", { expire: 0 });return NextResponse.json(row);
}
export async function DELETE(_request:NextRequest,context:{params:Promise<{id:string}>}){
 const {response,supabase}=await requireEditor();if(response)return response;const {id}=await context.params;
 const {data:row,error}=await supabase.from("advertisements").delete().eq("id",id).select("id").maybeSingle();if(error){console.error("Supabase advertisement delete failed",error);return NextResponse.json({error:"Could not delete advertisement."},{status:500});}if(!row)return NextResponse.json({error:"Advertisement not found."},{status:404});revalidateTag("advertisements", { expire: 0 });return NextResponse.json({ok:true});
}
