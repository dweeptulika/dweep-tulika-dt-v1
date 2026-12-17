import { NextRequest,NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/authorization";
import { revalidateTag } from "next/cache";
type Input={name?:string;designation?:string;department?:string;biography?:string;tagline?:string|null;image_url?:string|null;sort_order?:number;is_active?:boolean};
const fields="id,name,designation,department,biography,tagline,image_url,sort_order,is_active,created_at,updated_at";
function validUrl(v?:string|null){if(!v)return true;try{const u=new URL(v);return u.protocol==="https:"||u.protocol==="http:";}catch{return false;}}
export async function PATCH(request:NextRequest,context:{params:Promise<{id:string}>}){
 const {actor,response,supabase}=await requireAdmin();if(response||!actor)return response;const {id}=await context.params,input=await request.json() as Input;
 if(!input.name?.trim()||!input.designation?.trim())return NextResponse.json({error:"Name and designation are required."},{status:400});
 if((input.biography||"").length>2500||(input.tagline||"").length>180||!validUrl(input.image_url))return NextResponse.json({error:"Biography, tagline or image URL is invalid."},{status:400});
 const order=Number(input.sort_order??100);if(!Number.isInteger(order)||order<0)return NextResponse.json({error:"Sort order must be a non-negative integer."},{status:400});
 const {data:row,error:updateError}=await supabase.from("team_members").update({name:input.name.trim(),designation:input.designation.trim(),department:input.department?.trim()||"Editorial",biography:input.biography||"",tagline:input.tagline?.trim()||null,image_url:input.image_url||null,sort_order:order,is_active:input.is_active??true,updated_by:actor.id}).eq("id",id).select(fields).maybeSingle();if(updateError){console.error("Supabase team update failed",updateError);return NextResponse.json({error:"Could not update team member."},{status:500});}
 if(!row)return NextResponse.json({error:"Team member not found."},{status:404});revalidateTag("team-members", { expire: 0 });return NextResponse.json(row);
}
export async function DELETE(_request:NextRequest,context:{params:Promise<{id:string}>}){
 const {response,supabase}=await requireAdmin();if(response)return response;const {id}=await context.params;
 const {data:row,error}=await supabase.from("team_members").delete().eq("id",id).select("id").maybeSingle();if(error){console.error("Supabase team delete failed",error);return NextResponse.json({error:"Could not delete team member."},{status:500});}if(!row)return NextResponse.json({error:"Team member not found."},{status:404});revalidateTag("team-members", { expire: 0 });return NextResponse.json({ok:true});
}
