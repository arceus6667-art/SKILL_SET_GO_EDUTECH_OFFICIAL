import Link from "next/link";
import { DeliveryForm } from "./delivery-form";
import { param, type Query, type Row } from "@/lib/admin/data";
import { list,record,cell,dateIst } from "@/lib/admin/academic";
import { sessionDb } from "@/lib/supabase/server";
import { documentKinds,sampleLayout,welcomeBody,welcomeSubject,fillTemplate } from "@/lib/automation/templates";
import { emailReady,workerReady,setupReady } from "@/lib/automation/worker";
import { siteUrl } from "@/lib/site-config";
import { uuid } from "@/lib/admin/data";

const routes={"/admin/documents":"documents","/admin/email-automation":"mail_view","/admin/website-management":"site_read"} as const;
type Route=keyof typeof routes;
function Card({title,children}:{title:string;children:React.ReactNode}){
 return <section className="admin-card academic-card"><h2>{title}</h2>{children}</section>;
}
type Pick={id:string;label:string};
function PickList({name,label,choices,selected,required=false,multiple=false}:{name:string;label:string;choices:Pick[];selected?:string;required?:boolean;multiple?:boolean}){
 return <label>{label}<select name={name} defaultValue={multiple?[]:selected??""} multiple={multiple} size={multiple?5:undefined} required={required}>
 {!multiple&&<option value="">Select</option>}{choices.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label>;
}
const options=(data:unknown):Pick[]=>list(data).map(x=>({id:cell(x.id),label:cell(x.label)}));
const types=documentKinds.map(([id,label])=>({id,label}));
function Text({name,label,value,required=false,rows=4}:{name:string;label:string;value?:string;required?:boolean;rows?:number}){
 return <label>{label}<textarea name={name} defaultValue={value} required={required} rows={rows} maxLength={16000}/></label>;
}
function Field({name,label,value,required=false,type="text"}:{name:string;label:string;value?:string;required?:boolean;type?:string}){
 return <label>{label}<input name={name} defaultValue={value} required={required} type={type}/></label>;
}
function Check({name,label,checked=false,required=false}:{name:string;label:string;checked?:boolean;required?:boolean}){
 return <label className="admin-check"><input type="checkbox" name={name} value="yes" defaultChecked={checked} required={required}/>{label}</label>;
}
function Pages({page,total,query}:{page:number;total:number;query:Query}){
 const href=(p:number)=>"?"+new URLSearchParams({q:param(query.q),kind:param(query.kind),state:param(query.state),domain:param(query.domain),page:String(p)});
 return total>20?<nav aria-label="Pages" className="admin-buttons">{page>1&&<Link href={href(page-1)}>Previous</Link>}
 <span>Page {page} of {Math.ceil(total/20)}</span>{page*20<total&&<Link href={href(page+1)}>Next</Link>}</nav>:null;
}
function Documents({data,query,page}:{data:Row;query:Query;page:number}){
 const people=options(data.people),domains=options(data.domains);
 return <>
 <Card title="Upload and Issue a Candidate Document">
 <DeliveryForm op="upload" label="Save Document">
 <div className="academic-grid"><Field name="title" label="Document title" required/>
 <PickList name="enrollment" label="Candidate · Internship domain · Batch" choices={people} required/>
 <PickList name="kind" label="Document type" choices={types} required/>
 <label className="academic-upload">Upload From Your Device<input name="file" required type="file" accept="application/pdf"/><small>Approved PDF · Up to 3 MB</small></label></div>
 </DeliveryForm>
 <details><summary>Generate from an approved template</summary><DeliveryForm op="generate" label="Generate and Issue Document">
 <Field name="title" label="Document title" required/><PickList name="enrollment" label="Candidate" choices={people} required/>
 <PickList name="kind" label="Document type" choices={types.slice(0,3)} required/>
 </DeliveryForm></details>
 </Card>
 <Card title="Document Registry"><form method="get" className="admin-toolbar">
 <Field name="q" label="Search student, document or batch" value={param(query.q)}/><PickList name="domain" label="Domain" choices={domains} selected={param(query.domain)}/>
 <PickList name="kind" label="Document type" choices={types} selected={param(query.kind)}/>
 <PickList name="state" label="Status" choices={["draft","valid","revoked"].map(id=>({id,label:id}))} selected={param(query.state)}/>
 <button className="button button-outline button-sm">Filter</button></form>
 {!list(data.rows).length&&<p>No documents match these filters.</p>}
 {list(data.rows).map(row=>{
  const id=cell(row.id),url="/admin/document-file/document/"+id;
  return <article className="academic-record" key={id}><h3>{cell(row.title)||cell(row.document_type).replaceAll("_"," ")}</h3>
  <p>{[row.recipient_display_name,row.student_id,row.domain??row.programme_title,row.batch].filter(Boolean).join(" · ")}</p>
  <p>{cell(row.document_number)} · {cell(row.issued_on)} · {cell(row.status)==="valid"?"Published":cell(row.status)}</p>
  <div className="admin-buttons">
  {row.file===true&&<><a href={url}>Preview PDF</a><a href={url+"?download=1"}>Download PDF</a></>}
  {row.status!=="draft"&&<Link href={"/verify?token="+cell(row.verification_token)}>Verify</Link>}
  {row.status==="valid"&&row.file===true&&<Link href={"/admin/email-automation?attachment="+id+"&enrollment="+cell(row.enrollment_id)}>Send Email</Link>}
  </div>
  {row.status==="valid"&&<details><summary>Revoke document</summary><DeliveryForm op="revoke_document" id={id} label="Revoke Document"><Field name="reason" label="Revocation reason" required/></DeliveryForm></details>}
  </article>;
 })}<Pages page={page} total={Number(data.total??0)} query={query}/>
 </Card>
 <Card title="Bulk Document Actions"><DeliveryForm op="revoke_bulk" label="Revoke Selected Documents">
 <PickList name="selected" label="Published documents on this page" choices={list(data.rows).filter(x=>x.status==="valid").map(x=>({id:cell(x.id),label:cell(x.document_number)+" · "+cell(x.recipient_display_name)}))} multiple required/>
 <Field name="reason" label="Revocation reason" required/>
 <Check name="confirm" label="I authorize revocation of all selected documents." required/>
 </DeliveryForm></Card>
 <Card title="Document Templates">
 <p>Upload a background approved for official use. Include any authorized signature or recommendation language in the approved artwork.</p>
 <DeliveryForm op="template" label="Approve Template Version">
 <div className="academic-grid"><PickList name="kind" label="Document type" choices={types.slice(0,3)} required/>
 <Field name="version" label="Template version" required/><label className="academic-upload">Background<input name="file" type="file" accept="application/pdf,image/png,image/jpeg" required/></label></div>
 <Text name="layout" label="Field positions in PDF points from the bottom left" value={JSON.stringify(sampleLayout,null,2)} rows={9} required/>
 <Check name="approved" label="This background and its contents are authorized for official issuance." required/>
 </DeliveryForm>
 {list(data.templates).map(t=><article className="academic-list-row" key={cell(t.id)}><p>{cell(t.kind).replaceAll("_"," ")} · {cell(t.version)} · {t.archived_at?"Archived":"Active"}</p>
 <a href={"/admin/document-file/template/"+cell(t.id)}>Preview Sample</a></article>)}
 </Card></>;
}
function Email({data,query}:{data:Row;query:Query}){
 const settings=record(data.settings);
 const attachment=uuid(param(query.attachment)), enrollment=uuid(param(query.enrollment));
 return <>
 <Card title="Automation Controls">
 <p>Account provisioning {workerReady()?"configured":"not configured"} · Company email {emailReady()?"configured":"not configured"} · Secure activation {setupReady()?"configured":"not configured"}</p>
 <DeliveryForm op="settings" label="Save Automation Settings">
 <Check name="provision" label="Automatically provision an approved enrollment" checked={settings.provision===true}/>
 <Check name="offer" label="Automatically generate an approved offer letter" checked={settings.offer===true}/>
 <Check name="welcome" label="Automatically queue the welcome email" checked={settings.welcome===true}/>
 <Check name="completion" label="Generate eligible completion documents after approval" checked={settings.completion===true}/>
 <Check name="certificate_email" label="Email published completion documents" checked={settings.certificate_email===true}/>
 <Check name="support_email" label="Email a notice after a public support reply" checked={settings.support_email===true}/>
 <Check name="assignment_email" label="Email upcoming assignment reminders" checked={settings.assignment_email===true}/>
 <Check name="paused" label="Pause outgoing automation" checked={settings.paused===true}/>
 <Field name="subject" label="Welcome email subject" value={cell(settings.subject)||welcomeSubject} required/>
 <Text name="body" label="Welcome email body" value={cell(settings.body)||welcomeBody} rows={12} required/>
 </DeliveryForm>
 <details><summary>Preview saved welcome email</summary><p>{cell(settings.subject)||welcomeSubject}</p>
 <pre className="academic-message">{fillTemplate(cell(settings.body)||welcomeBody,{student_name:"Sample Student",student_id:"SSG999",internship_domain:"Web Development",batch_id:"SAMPLE",start_date:"2026-12-15",secure_account_setup_link:"[One-time account setup link]"})}</pre></details>
 </Card>
 <Card title="Compose Email"><DeliveryForm op="compose" label="Queue Email">
 <div className="academic-grid"><PickList name="scope" label="Recipients" selected="one" required choices={[
 {id:"one",label:"Individual student"},{id:"selected",label:"Selected students"},{id:"domain",label:"Internship domain"},{id:"batch",label:"Batch"},{id:"test",label:"Send a test to my staff address"}]}/>
 <PickList name="enrollment" label="Individual student" selected={enrollment??undefined} choices={options(data.people)}/></div>
 <PickList name="selected" label="Selected students" choices={options(data.people)} multiple/>
 <label>Domain or batch<select name="scope_id"><option value="">Select</option>
 <optgroup label="Domains">{options(data.domains).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>
 <optgroup label="Batches">{options(data.batches).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</optgroup></select></label>
 <Field name="subject" label="Subject" required/><Text name="body" label="Message" required/>
 {attachment&&<Check name="attach_selected" label="Attach the selected official document" checked required/>}
 {attachment&&<input type="hidden" name="attachments" value={attachment}/>}
 <Field name="schedule" label="Schedule send (IST) · Blank sends now" type="datetime-local"/>
 <Check name="confirm" label="I approve sending this message individually to everyone in the selected group."/>
 </DeliveryForm></Card>
 <Card title="Onboarding Queue">
 {!list(data.onboarding).length&&<p>No approved enrollments are waiting.</p>}
 {list(data.onboarding).map(j=><article className="academic-list-row" key={cell(j.id)}><div><strong>{cell(j.legal_name)}</strong>
 <p>{cell(j.status)} · {dateIst(j.created_at)}{j.overdue?" · Delivery overdue":""}{j.last_error?" · "+cell(j.last_error):""}</p></div>
 {["failed","queued"].includes(cell(j.status))&&<DeliveryForm op="run_onboarding" id={cell(j.id)} label="Run or Resume Onboarding"/>}</article>)}
 </Card>
 <Card title="Completion Documents Queue">
 {!list(data.completion_jobs).length&&<p>No completion documents are queued.</p>}
 {list(data.completion_jobs).map(j=><article className="academic-list-row" key={cell(j.id)}><p>{cell(j.display_name)} · {cell(j.kind)} · {cell(j.status)} {cell(j.error)}</p>
 {j.status==="failed"&&<DeliveryForm op="retry_completion" id={cell(j.id)} label="Retry Generation"/>}</article>)}
 </Card>
 <Card title="Delivery History">
 {!list(data.rows).length&&<p>No email jobs yet.</p>}
 {list(data.rows).map(j=><article className="academic-list-row" key={cell(j.id)}><div><strong>{cell(j.subject)}</strong>
 <p>{cell(j.recipient)} · {cell(j.student)} · {cell(j.trigger_source)}</p>
 <p>{cell(j.status)==="accepted"?"Provider Accepted":cell(j.status)} · {cell(j.attempts)} attempts · {dateIst(j.sent_at)}</p>
 <p>{cell(j.provider_id)} {cell(j.error)} {Array.isArray(j.attachment_ids)?j.attachment_ids.length+" attachments":""}</p></div>
 {j.status==="failed"&&<DeliveryForm op="retry_mail" id={cell(j.id)} label="Retry Failed Email"/>}</article>)}
 </Card></>;
}
function Website({data}:{data:Row}){
 const s=record(data.settings);
 const content=[["cms_home","Homepage",{label:"Internship management platform",lead:"Learn.",emphasis:"Build.",title:"Prove Your Potential.",description:"Build practical skills through structured virtual internships."}],
 ["cms_contact","Contact and Social Links",{email:"",linkedin:"",instagram:""}],["cms_faq","FAQ",{items:[{question:"",answer:""}]}],
 ["cms_benefits","Programme Benefits",{items:[{key:"resources",title:"Learning resources",text:""}]}]] as const;
 return <>
 <Card title="Website Content">{content.map(([key,label,initial])=><details key={key}><summary>{label}</summary><DeliveryForm op="site_save" label={"Save "+label}>
 <input type="hidden" name="key" value={key}/><Text name="json" label="Editable content" rows={8} value={JSON.stringify(s[key]??initial,null,2)} required/>
 </DeliveryForm></details>)}</Card>
 <Card title="Public Announcements"><DeliveryForm op="site_announcement" label="Publish Announcement">
 <Field name="title" label="Title" required/><Text name="body" label="Announcement" required/>
 <div className="academic-grid"><Field name="schedule" label="Start (IST)" type="datetime-local"/>
 <Field name="expiry" label="End (IST)" type="datetime-local"/></div>
 <Check name="confirm" label="I authorize public publication." required/>
 </DeliveryForm></Card>
 <Card title="Courses"><DeliveryForm op="course_save" label="Save Course">
 <div className="academic-grid"><Field name="slug" label="Course URL slug" required/><Field name="title" label="Course title" required/>
 <Field name="difficulty" label="Difficulty" required/><PickList name="state" label="Status" selected="draft" choices={["draft","published","coming_soon","archived"].map(id=>({id,label:id}))} required/></div>
 <Text name="body" label="Course description" required/></DeliveryForm>
 {list(data.courses).map(c=><p key={cell(c.id)}>{cell(c.title)} · {cell(c.slug)} · {cell(c.status)}</p>)}</Card>
 <Card title="Versioned Policies"><DeliveryForm op="policy_publish" label="Publish New Policy Version">
 <PickList name="kind" label="Policy" choices={[{id:"terms",label:"Terms and Conditions"},{id:"privacy",label:"Privacy Policy"},{id:"refund",label:"Refund Policy"}]} required/>
 <Field name="version" label="Version label" required/><Text name="body" label="Approved policy text" rows={10} required/>
 <Check name="confirm" label="I authorize publication of this policy version." required/></DeliveryForm>
 {list(data.policies).map(p=><p key={cell(p.id)}>{cell(p.kind)} · {cell(p.version)} · {p.published_at?"Published":"Historical"}</p>)}</Card>
 </>;
}

export async function DeliveryWorkspace({path,query}:{path:Route;query:Query}){
 const db=await sessionDb();
 const page=Math.min(5000,Math.max(1,Math.trunc(Number(param(query.page)))||1));
 const result=await db?.rpc("ssg_staff_delivery",{op:routes[path],v:{q:param(query.q),scope_id:uuid(param(query.domain)),kind:param(query.kind),state:param(query.state),offset:(page-1)*20}}).abortSignal(AbortSignal.timeout(12000));
 if(result?.data?.status!=="ok")return <p className="admin-card" role="alert">Delivery records are unavailable.</p>;
 const data=result.data as Row;
 return path==="/admin/documents"?<Documents data={data} query={query} page={page}/>:path==="/admin/email-automation"?
  <><Email data={data} query={query}/><p>Company site {new URL(siteUrl).hostname}</p></>:<Website data={data}/>;
}
