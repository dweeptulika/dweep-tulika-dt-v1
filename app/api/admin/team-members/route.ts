import { NextRequest,NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { revalidateTag } from "next/cache";
import { rewriteSupabaseStorageUrl } from "@/lib/media/public-url";
import { requireAdmin } from "@/lib/auth/authorization";
type Input={name?:string;designation?:string;department?:string;biography?:string;tagline?:string|null;image_url?:string|null;sort_order?:number;is_active?:boolean};
const fields="id,name,designation,department,biography,tagline,image_url,sort_order,is_active,created_at,updated_at";
function validUrl(v?:string|null){if(!v)return true;try{const u=new URL(v);return u.protocol==="https:"||u.protocol==="http:";}catch{return false;}}
function validate(i:Input){if(!i.name?.trim()||!i.designation?.trim())return "Name and designation are required.";if((i.biography||"").length>2500||(i.tagline||"").length>180)return "Biography or tagline exceeds the allowed length.";if(!validUrl(i.image_url))return "Profile photograph must be a valid HTTP or HTTPS URL.";if(i.sort_order!==undefined&&(!Number.isInteger(Number(i.sort_order))||Number(i.sort_order)<0))return "Sort order must be a non-negative integer.";return null;}
export async function GET(){const {response,supabase}=await requireAdmin();if(response)return response;type TeamMemberRow = { [column: string]: unknown; image_url: string | null };const {data:rows,error}=await supabase.from("team_members").select(fields).order("sort_order",{ascending:true}).order("created_at",{ascending:true});if(error){console.error("Supabase team list failed",error);return NextResponse.json({error:"Could not load team members."},{status:503});}return NextResponse.json((rows||[]).map((row) => ({ ...row, image_url: rewriteSupabaseStorageUrl(row.image_url) })),{headers:{"Cache-Control":"private, no-store"}});}
export async function POST(request:NextRequest){
 const {actor,response,supabase}=await requireAdmin();if(response||!actor)return response;const input=await request.json() as Input,error=validate(input);if(error)return NextResponse.json({error},{status:400});
 const {data:row,error:insertError}=await supabase.from("team_members").insert({id:randomUUID(),name:input.name!.trim(),designation:input.designation!.trim(),department:input.department?.trim()||"Editorial",biography:input.biography||"",tagline:input.tagline?.trim()||null,image_url:input.image_url||null,sort_order:Number(input.sort_order??100),is_active:input.is_active??true,created_by:actor.id,updated_by:actor.id}).select(fields).single();if(insertError){console.error("Supabase team insert failed",insertError);return NextResponse.json({error:"Could not add team member."},{status:insertError.code==="23505"?409:500});}
 revalidateTag("team-members", { expire: 0 });
 return NextResponse.json(row,{status:201});
}
