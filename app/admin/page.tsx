import { WorkspaceBoundary } from "@/components/auth/workspace";
import Link from "next/link";
import { accountAccess } from "@/lib/auth";
import { sessionDb } from "@/lib/supabase/server";
import { adminViews,adminView,adminFilter } from "@/lib/admin";
import { signOut } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { AdminBatchForm } from "@/components/admin-batch-form";
export const dynamic="force-dynamic";
const columns:Record<string,string[]>={applications:["name","email","domain","batch","status","reference"],payments:["name","email","amount_minor","currency","provider_status","review_status","provider_reference"],candidates:["name","email","student_id","domain","batch","status"],batches:["code","opens_at","closes_at","starts_at","capacity","registration_mode"],documents:["document_number","document_type","name","programme","status","issued_on"],support:["reference","subject","category","status","created_at"]};
const label=(value:string)=>value.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase());
function cell(key:string,value:unknown){if(value===null||value===undefined)return "—";if(key==="amount_minor")return "₹"+(Number(value)/100).toLocaleString("en-IN");if(key.endsWith("_at")){const date=new Date(String(value));if(Number.isFinite(date.getTime()))return date.toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});}return String(value);}
export default async function Admin({searchParams}:{searchParams:Promise<{view?:string;q?:string;page?:string;batch?:string}>}) {
 if((await accountAccess()).status!=="admin")return <WorkspaceBoundary role="admin"/>;
 const query=await searchParams,view=adminView(query.view),filter=adminFilter(query);
 const db=await sessionDb();
 const {data,error}=await db!.rpc("ssg_admin_read",{p_section:view,p_filter:filter});
 const available=!error && data?.status==="ok";
 const rows:Record<string,unknown>[]=available&&Array.isArray(data.rows)?data.rows:[];
 const metrics:Record<string,number>=available?data.metrics||{}:{};
 const total=available?Number(data.total)||0:0,page=filter.offset/10+1;
 const href=(next:number)=>"/admin?"+new URLSearchParams({view,q:filter.q,page:String(next),...(filter.batch?{batch:filter.batch}:{})});
 return <section className="frame admin-console"><header className="admin-console-heading"><div><p className="eyebrow">Skill Set Go · Administration</p><h1>Admin workspace</h1><p>Manage enrollment, review activity, and keep your programmes on track.</p></div><form action={signOut}><Button variant="outline">Sign out</Button></form></header>
 <nav className="admin-navigation" aria-label="Admin sections">{Object.entries(adminViews).map(([id,title])=><Link key={id} href={"/admin?view="+id} aria-current={id===view?"page":undefined}>{title}</Link>)}</nav>
 {!available?<div role="alert" className="card admin-empty"><h2>Admin data could not be loaded</h2><p>Your sign-in is preserved. Retry, or confirm that your account has an active administrator role and a current authenticator verification.</p><Link href={"/admin?view="+view}>Retry this section</Link></div>:<>
 {view==="overview"?<><div className="admin-metrics">{[["registrations","Applications"],["registeredStudents","Registered students"],["paidCandidates","Paid candidates"],["paymentPending","Payment pending"],["awaitingReview","Submissions to review"],["offerSent","Offer letters sent"]].map(([id,title])=><div className="card" key={id}><span>{title}</span><strong>{Number(metrics[id])||0}</strong></div>)}</div><div className="admin-quick-links"><Link href="/admin?view=applications"><h2>Applications</h2><p>Find applicants and enrollment status.</p></Link><Link href="/admin?view=payments"><h2>Payments</h2><p>Review provider-confirmed payments and pending records.</p></Link><Link href="/admin?view=batches"><h2>Enrollment windows</h2><p>Control registration dates and batch capacity.</p></Link></div><section className="card admin-empty"><h2>Weekly learning progress</h2>{Array.isArray(data.weekly)&&data.weekly.length?<ul>{data.weekly.map((week:{week:number;submitted:number;assessed:number})=><li key={week.week}>Week {week.week}: {week.submitted} submitted · {week.assessed} assessed</li>)}</ul>:<p>No weekly activity yet.</p>}</section></>:<>
 <form className="admin-filters" action="/admin"><input type="hidden" name="view" value={view}/><label>Search<input name="q" defaultValue={filter.q} maxLength={120} placeholder="Name, email, reference…"/></label><label>Batch<select name="batch" defaultValue={filter.batch||""}><option value="">All batches</option>{(data.batches||[]).map((batch:{id:string;label:string})=><option value={batch.id} key={batch.id}>{batch.label}</option>)}</select></label><Button>Search records</Button><Link href={"/admin?view="+view}>Clear</Link></form>
 <h2>{adminViews[view]}</h2><p>{total} matching records · Page {page} · Dates shown in IST</p>
 {rows.length?<div className="admin-table"><table><thead><tr>{columns[view].map(key=><th key={key}>{label(key)}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={String(row.id||index)}>{columns[view].map(key=><td key={key}>{cell(key,row[key])}</td>)}</tr>)}</tbody></table></div>:<div className="card admin-empty"><h3>No matching records</h3><p>Try clearing the search or choosing another batch.</p></div>}
 {view==="batches"?rows.map(row=><AdminBatchForm key={String(row.id)} batch={row}/>):null}
 <nav className="admin-pagination" aria-label="Record pages">{page>1?<Link href={href(page-1)}>Previous page</Link>:null}{filter.offset+10<total?<Link href={href(page+1)}>Next page</Link>:null}</nav></>}
 </>}</section>;
}
