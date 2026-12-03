import Link from "next/link";
import { academicRead, cell, dateIst, inputIst, list, record, type AcademicData } from "@/lib/admin/academic";
import { param, type Choice, type Query, type Row } from "@/lib/admin/data";
import { adminHref, type Section } from "@/lib/admin/modules";
import { AcademicForm } from "./academic-form";
import { CommunityView } from "@/components/community/view";
import { RefreshWorkspace } from "@/components/student/controls";
import { validateWorkUrl } from "@/lib/student/learning-format";
import { resourceCategories } from "@/lib/student/learning-format";

const credentials = [["experience_letter","Certificate of Experience"],["letter_of_recommendation","Letter of Recommendation"],["certificate_of_completion","Certificate of Completion"]];
const methods = ["pdf","zip","image","source","github","drive","demo","report","text"];
const field = (row:Row,key:string) => cell(row[key]);
const choice = (values:unknown) => Array.isArray(values) ? values.map(String) : [];
const makeChoices = (items:string[]):Choice[] => items.map((id)=>({id,label:id.replaceAll("_"," ")}));
const history = (row:Row) => row.archived_at ? "archived" : row.published_at ? "published" : "draft";

function Select({name,label,choices,current,required=false,blank="Select"}:{name:string;label:string;choices:Choice[];current?:string;required?:boolean;blank?:string}) {
  return <label>{label}<select name={name} defaultValue={current??""} required={required}>
    <option value="">{blank}</option>{choices.map(({id,label})=><option value={id} key={id}>{label}</option>)}
  </select></label>;
}
function Input({name,label,value,type="text",required=false}:{name:string;label:string;value?:string;type?:string;required?:boolean}) {
  return <label>{label}<input name={name} type={type} defaultValue={value} required={required} step={type==="number"?"any":undefined} /></label>;
}
function Text({name,label,value,required=false,max=4000}:{name:string;label:string;value?:string;required?:boolean;max?:number}) {
  return <label>{label}<textarea name={name} rows={4} defaultValue={value} required={required} maxLength={max}/></label>;
}
function Flag({name,label,checked=false,value="yes"}:{name:string;label:string;checked?:boolean;value?:string}) {
  return <label className="admin-check"><input type="checkbox" name={name} value={value} defaultChecked={checked}/>{label}</label>;
}
function Card({title,children}:{title:string;children:React.ReactNode}) {
  return <section className="admin-card academic-card"><h2>{title}</h2>{children}</section>;
}

function CurriculumForm({section,row,data}:{section:Section;row:Row;data:AcademicData}) {
  const task=section==="tasks", material=section==="resources", batch=section==="batches";
  const op=task?"task":material?"resource":batch?"batch":"domain";
  const title=task?"Publish a Dated Weekly Task":material?"Publish Domain Learning Material":batch?"Batch Management":"Internship Domains";
  const label=task?"Save Task":material?"Save Resource":batch?(row.id?"Save Batch":"Create Batch"):"Save Domain";
  return <Card title={title}><AcademicForm op={op} id={field(row,"id")||undefined} label={label} upload={task||material} wide>
    {batch ? <>
      <div className="academic-grid">
        <label>Batch ID<input name="code" readOnly={Boolean(row.id)} defaultValue={field(row,"code")} required /></label>
        <Select name="state" label="Batch status" choices={makeChoices(["draft","active","completed","archived"])} current={field(row,"academic_status")||"draft"} required/>
        {([["opens","opens_at","Registration starts"],["closes","closes_at","Registration ends"],["starts","starts_at","Internship starts"],
          ["ends","ends_at","Internship ends"],["submissions_open","submissions_open_at","Submissions open"]] as const).map(([name,key,label])=>
          <Input name={name} label={label+" (IST)"} type="datetime-local" value={inputIst(row[key])} required key={key}/>)}
        <Input name="capacity" label="Seat capacity" type="number" value={field(row,"capacity")} required/>
        <Input name="pass_percent" label="Passing marks (%)" type="number" value={field(row,"pass_percent")} required/>
      </div>
      <details><summary>Allowed domains and credential entitlements</summary>
        <div className="academic-grid">{data.domains.map(({id,label})=><Flag key={id} name="domains" value={id} label={label} checked={choice(row.allowed_domain_ids).includes(id)}/>)}</div>
        <p>Leave all domains unchecked to allow every published domain.</p>
        <div className="academic-grid">{credentials.map(([key,label])=><Flag key={key} name="credentials" value={key} label={label} checked={choice(row.completion_credentials).includes(key)}/>)}</div>
      </details>
      <div className="academic-grid"><Flag name="enabled" label="Enable internal enrollment" checked={row.registration_mode==="internal"}/>
        <Flag name="flexible" label="Allow flexible completion" checked={row.flexible_completion===true}/>
        <Flag name="announce" label="Show on landing page" checked={row.announcement_enabled===true}/></div>
    </> : task||material ? <>
      <div className="academic-grid">
        <Input name="title" label={task?"Title":"Resource title"} required value={field(row,"title")}/>
        <Select name="domain" label="Domain" choices={data.domains} current={field(row,"domain_id")} required={task} blank={task?"Select domain":"All domains"}/>
        <Select name="batch" label="Batch" choices={data.batches} current={field(row,"batch_id")} required={task} blank={task?"Select batch":"All batches"}/>
        <Select name="week" label="Week" choices={makeChoices(["1","2","3","4"])} current={field(row,"week")||(task?"1":"")} required={task} blank={task?"Select week":"All weeks"}/>
        {task ? <Input name="due" label="Deadline (IST)" type="datetime-local" required value={inputIst(row.due_at)}/> :
          <><Input name="url" label="Or Resource URL" type="url" value={field(row,"external_url")}/>
          <Select name="category" label="Category" choices={Object.entries(resourceCategories).map(([id,label])=>({id,label}))} current={field(row,"category")||"guide"} required/></>}
        <Select name="state" label="Publication status" choices={makeChoices(["draft","published","archived"])} current={row.id?history(row):"published"} required/>
      </div>
      {task ? <>
        <Text name="instructions" label="Instructions" required value={field(row,"instructions")} max={16000}/>
        <details><summary>Advanced assignment settings</summary><div className="academic-grid">
          <Input name="marks" label="Maximum marks" type="number" value={field(row,"max_marks")||"100"} required/>
          <Text name="deliverables" label="Deliverables" value={field(row,"deliverables")}/>
          <Text name="rules" label="Submission rules" value={field(row,"submission_requirements")}/>
          <div className="academic-grid">{methods.map((key)=><Flag key={key} name="methods" label={key.toUpperCase()} value={key}
            checked={row.id?choice(row.submission_methods).includes(key):["pdf","zip","github","report"].includes(key)}/>)}</div>
          <Flag name="extensions" label="Allow deadline extensions" checked={row.extensions_allowed===true}/>
          <Flag name="required" label="Required for completion" checked={row.required!==false}/>
          <Flag name="flexible" label="Accept work after the deadline" checked={row.deadline_policy==="flexible"}/>
        </div></details>
      </> : <Text name="description" label="Description" value={field(row,"description")}/>}
    </> : <>
      <div className="academic-grid">
        <Input name="title" label="Domain title" required value={field(row,"title")}/>
        <label>URL slug<input name="slug" required readOnly={Boolean(row.id)} defaultValue={field(row,"slug")} pattern="[a-z0-9]+(-[a-z0-9]+)*"/></label>
        <Input name="category" label="Category" required value={field(row,"category")}/>
        <Select name="state" label="Status" required choices={makeChoices(["draft","published","archived"])} current={row.archived_at?"archived":row.published?"published":"draft"}/>
      </div><Text name="summary" label="Summary" value={field(row,"summary")} required max={1500}/>
      <Flag name="enabled" label="Allow enrollment" checked={Boolean(row.enrollment_enabled)}/>
    </>}
  </AcademicForm></Card>;
}

function CurriculumRows({section,rows}:{section:Section;rows:Row[]}) {
  return <Card title={section==="website-management"?"Domain Catalogue":"Published and Draft Records"}>
    {!rows.length && <p>No records for these filters.</p>}
    {rows.map((row)=><article className="academic-list-row" key={field(row,"id")}>
       <div><strong>{field(row,"title")||field(row,"code")}</strong><p>{[field(row,"domain"),row.week?"Week "+row.week:"",field(row,"batch"),
         row.due_at?dateIst(row.due_at):"",row.starts_at?dateIst(row.starts_at):"",row.academic_status|| (row.published?"published":history(row))].filter(Boolean).join(" · ")}</p>
         {(row.instructions||row.description)?<details><summary>Preview</summary><p className="academic-message">{field(row,"instructions")||field(row,"description")}</p></details>:null}
       </div>
       <div className="admin-buttons"><Link href={adminHref(section)+"/"+row.id}>Edit</Link>
       {row.guide ? <a href={"/admin/academic-file/resource/"+row.guide}>Open Guide</a> : section==="resources" ?
         <a href={"/admin/academic-file/resource/"+row.id}>{row.storage_path?"Download":"Open Resource"}</a> : null}</div>
    </article>)}
  </Card>;
}

function Weekly({rows,detail,writable}:{rows:Row[];detail:boolean;writable:boolean}) {
  if (detail && rows[0]) {
    const row=rows[0], p=record(row.progress);
    return <div className="admin-stack"><Card title={"Completion Review · "+field(row,"name")}>
      <dl className="admin-fields">{Object.entries({Required:p.required,Submitted:p.submitted,Reviewed:p.reviewed,Approved:p.approved,
        "Pending revisions":p.revisions,"Marks":p.marks==null?"—":p.marks+" / "+p.max_marks,"Passing threshold":p.threshold==null?"Not configured":p.threshold+"%",
        Payment:p.source==="cashfree"?(p.payment_ok?"Verified":"Awaiting verification"):"Legacy terms","Current approval":p.approval??"Pending"}).map(([key,value])=>
        <div key={key}><dt>{key}</dt><dd>{String(value??"—")}</dd></div>)}</dl>
      <p>Credential entitlements {list(p.entitlements).map((item)=>field(item,"type")+" ("+field(item,"status")+")").join(", ")||"—"}</p>
      <p>Configured credentials {choice(p.configured_credentials).join(", ")||"—"}</p>
      {writable && p.eligible===true && p.approval!=="approved" && <AcademicForm op="complete" id={field(row,"id")} label="Approve Completion"/>}
    </Card>{writable && <Card title="Deadline Extensions">
       {list(row.tasks).filter((item)=>item.extensions_allowed).map((item)=><AcademicForm key={field(item,"id")} op="extension" id={field(item,"id")} label="Extend Deadline">
         <Input name="due" label={field(item,"title")+" · new deadline (IST)"} type="datetime-local" value={inputIst(item.due_at)} required/>
       </AcademicForm>)}
       {!list(row.tasks).some((item)=>item.extensions_allowed)&&<p>No assignments allow extensions for this batch and domain.</p>}
    </Card>}</div>;
  }
  return <Card title="Week 1–4 Submission Register">
    {rows.length ? <div className="admin-table-wrap"><table><thead><tr>{["Student","Batch / Domain","Week 1","Week 2","Week 3","Week 4","Progress","Completion"].map(k=><th key={k}>{k}</th>)}</tr></thead>
      <tbody>{rows.map((row)=>{
        const p=record(row.progress), weeks=record(p.weeks);
        return <tr key={field(row,"id")}><td><Link href={"/admin/weekly-tracking/"+row.id}>{field(row,"name")}</Link><br/>{field(row,"student_id")}</td>
          <td>{field(row,"batch")}<br/>{field(row,"domain")}</td>
          {[1,2,3,4].map((n)=>{const w=record(weeks[String(n)]);return <td key={n}>{w.required==null?"—":<>
             {String(w.submitted)} / {String(w.required)} submitted<br/>{String(w.assessed)} assessed · {String(w.approved)} approved
             {w.marks!=null && <><br/>{String(w.marks)} / {String(w.max_marks)} marks</>}
             {Number(w.revisions)>0 && <><br/>Revision requested</>}</>}</td>;})}
          <td>{Object.values(weeks).filter((w)=>record(w).submitted===record(w).required).length}/4 submitted<br/>
            {Object.values(weeks).filter((w)=>record(w).assessed===record(w).required).length}/4 assessed</td>
          <td>{p.eligible?"Eligible":"Requirements pending"}<br/>{field(p,"approval")||"Awaiting approval"}</td></tr>;
      })}</tbody></table></div>:<p>No matching enrollments.</p>}
  </Card>;
}

function Tabs({items,selected,query}:{items:[string,string][];selected:string;query:Query}) {
  return <nav className="admin-buttons academic-tabs" aria-label="Views">{items.map(([key,label])=>{
    const search=new URLSearchParams({tab:key});
    for(const f of ["batch","domain","q"]) if(param(query[f])) search.set(f,param(query[f]));
    return <Link className="button button-outline button-sm" aria-current={key===selected?"page":undefined} key={key} href={"?"+search}>{label}</Link>;
  })}</nav>;
}
function Assessments({data,query}:{data:AcademicData;query:Query}) {
  const tab=param(query.tab)==="completed"?"completed":"pending";
  return <Card title="Project Assessment">
    <p>Review submitted work and publish marks and feedback to the student’s Tasks tab.</p>
    <Tabs items={[["pending","Yet for Review · "+(data.pending??0)],["completed","Completed · "+(data.assessed??0)]]} selected={tab} query={query}/>
    {!data.rows.length && <p>No submissions in this view.</p>}
    {data.rows.map((row)=>{
      const link=Object.values(record(row.links)).map((item)=>validateWorkUrl(cell(item),"demo")).find(Boolean);
      return <article className="academic-record" key={field(row,"id")}>
        <strong>{field(row,"name")} · Week {field(row,"week")}</strong>
        <p>{field(row,"domain")} · {field(row,"email")} · Attempt {field(row,"attempt")} · {dateIst(row.submitted_at)}</p>
        <p>{field(row,"assignment")} · {field(row,"status").replaceAll("_"," ")}</p>
        <div className="admin-buttons">{list(row.files).map((f)=><a className="button button-outline button-sm" href={"/admin/academic-file/submission/"+f.id} key={field(f,"id")}>Open File · {field(f,"name")}</a>)}
         {link && <a href={link} target="_blank" rel="noreferrer">Open Project Link</a>}</div>
        {!!list(row.reviews).length && <details><summary>Assessment history</summary>{list(row.reviews).map((r)=><p className="academic-message" key={field(r,"id")}>{dateIst(r.reviewed_at)} · {field(r,"status")} · {field(r,"marks")}/{field(r,"max_marks")}<br/>{field(r,"feedback")}</p>)}</details>}
        {row.latest===true && (tab==="pending"||row.status==="reviewed") && <AcademicForm op="review" id={field(row,"id")} label="Save Assessment" wide>
          <Input name="marks" label={"Marks / "+field(row,"max_marks")} type="number" required value={field(list(row.reviews)[0]??{},"marks")}/>
          <Text name="feedback" label="Feedback"/>
          <Select name="outcome" label="Assessment outcome" required current="approved" choices={row.status==="reviewed"?[{id:"approved",label:"Approve work"}]:
            [{id:"reviewed",label:"Reviewed"},{id:"approved",label:"Approve work"},{id:"revision_required",label:"Request revisions"}]}/>
        </AcademicForm>}
      </article>;
    })}
  </Card>;
}

function Notifications({data,writable}:{data:AcademicData;writable:boolean}) {
  return <>{writable && <Card title="Publish a Notification"><AcademicForm op="campaign" label="Publish Notification" wide>
    <div className="academic-grid"><Input name="title" label="Title" required/>
      <Select name="audience" label="Audience" required current="all" choices={[{id:"all",label:"All students"},{id:"domain",label:"Selected domain"},{id:"batch",label:"Selected batch"},{id:"student",label:"Selected student"},{id:"group",label:"Custom group"}]}/>
    </div><Text name="message" label="Message" required max={800}/>
    <details><summary>Audience selection and scheduling</summary><div className="academic-grid">
      <Select name="audience_domain" label="Domain" choices={data.domains}/><Select name="audience_batch" label="Batch" choices={data.batches}/>
      <Select name="audience_student" label="Student" choices={data.people??[]}/>
      <label>Custom group<select name="audience_group" multiple size={5}>{(data.people??[]).map(({id,label})=><option value={id} key={id}>{label}</option>)}</select></label>
      <Input name="starts" label="Publish at (IST)" type="datetime-local"/><Input name="ends" label="Expires at (IST)" type="datetime-local"/>
      <Input name="cta" label="CTA URL (optional)" type="url"/><Flag name="floating" label="Show an unread floating notice"/>
    </div></details>
  </AcademicForm></Card>}
  <Card title="Announcement History">{!data.rows.length&&<p>No announcements yet.</p>}
  {data.rows.map(row=><article className="academic-list-row" key={field(row,"id")}>
    <div><strong>{field(row,"title")}</strong><p>{field(row,"audience")} · {dateIst(row.starts_at)}{row.archived_at?" · Archived":""}</p>
    <p className="academic-message">{field(row,"body")}</p></div>
    {writable && !row.archived_at && <AcademicForm op="archive_campaign" id={field(row,"id")} label="Archive Announcement"/>}
  </article>)}</Card></>;
}

function Inbox({data,query,detail}:{data:AcademicData;query:Query;detail:boolean}) {
  const row=data.rows[0], tab=param(query.tab)==="resolved"?"resolved":"open";
  return <Card title="Support Inbox"><p>{data.pending??0} conversations with new activity</p><RefreshWorkspace label="Refresh Replies"/>
    {!detail ? <>
      <Tabs items={[["open","Open conversations"],["resolved","Resolved conversations"]]} selected={tab} query={query}/>
      {!data.rows.length&&<p>No conversations in this view.</p>}
      {data.rows.map(item=><article className="academic-list-row" key={field(item,"id")}><div><strong>{field(item,"subject")}</strong>
         <p>{field(item,"name")||field(item,"email")} · {field(item,"status")} · {field(item,"priority")} · {dateIst(item.updated_at)}</p></div>
         <Link href={"/admin/support/"+item.id}>Open Conversation</Link></article>)}
    </> : row && <>
      <dl className="admin-fields">{[["Sender name",row.name],["Student ID",row.student_id],["Registered email",row.email],["Status",row.status]].map(([key,value])=>
        <div key={String(key)}><dt>{String(key)}</dt><dd>{cell(value)||"—"}</dd></div>)}</dl>
      <h3>{field(row,"subject")}</h3>
      <article className="academic-record"><small>{dateIst(row.created_at)}</small><p className="academic-message">{field(row,"message")}</p></article>
      {list(row.thread).map(m=><article className="academic-record" key={field(m,"id")}><strong>{m.internal?"Private staff note":field(m,"role")}</strong>
        <small> · {dateIst(m.at)}</small><p className="academic-message">{field(m,"body")}</p></article>)}
      {row.enrollment_id && !["closed","resolved"].includes(field(row,"status")) ?
        <AcademicForm op="reply" id={field(row,"id")} label="Send Reply" wide><Text name="message" label="Reply" required max={2500}/></AcademicForm> : null}
      <details><summary>Staff tools</summary><AcademicForm op="note" id={field(row,"id")} label="Save Private Note">
        <Text name="message" label="Staff-only note" required max={2500}/></AcademicForm>
        <AcademicForm op="ticket" id={field(row,"id")} label="Save Status / Assignment"><div className="academic-grid">
          <Select name="state" label="Status" required current={field(row,"status")} choices={makeChoices(["open","in_progress","awaiting_student","resolved","closed"])}/>
          <Select name="priority" label="Priority" required current={field(row,"priority")} choices={makeChoices(["low","normal","high","urgent"])}/>
          <Select name="assigned" label="Assign to" current={field(row,"assigned_staff_id")} choices={data.people??[]} blank="Unassigned"/>
        </div></AcademicForm>
      </details>
      <AcademicForm op="seen" id={field(row,"id")} label="Mark as Read"/>
    </>}
  </Card>;
}

export async function AcademicWorkspace({section,query,id,role}:{section:Section;query:Query;id?:string;role:string}) {
  if(section==="community-management") return <CommunityView query={query} staff/>;
  const page=Math.min(6666,Math.max(1,Math.trunc(Number(param(query.page)))||1));
  const data=await academicRead(section,id?{}:query,id,(page-1)*15);
  if(!data) return <p className="admin-card" role="alert">Academic records could not be loaded.</p>;
  if(id&&!data.rows.length) return <p className="admin-card">This record could not be found.</p>;
  const writable=["administrator","super_admin"].includes(role);
  const editor=["batches","website-management","tasks","resources"].includes(section);
  const base=adminHref(section);
  const search=new URLSearchParams();
  for(const key of ["tab","q","batch","domain","status"]) if(param(query[key])) search.set(key,param(query[key]));
  const previous=new URLSearchParams(search), next=new URLSearchParams(search);
  previous.set("page",String(page-1)); next.set("page",String(page+1));
  return <>
    {id ? <Link href={base}>Back to {section.replaceAll("-"," ")}</Link> : ["batches","weekly-tracking","tasks","resources","submissions","support"].includes(section) &&
      <form action={base} className="admin-toolbar admin-card" method="get">
        {param(query.tab)&&<input type="hidden" name="tab" value={param(query.tab)}/>}
        {section!=="support"&&<><Select name="batch" label="Batch" choices={data.batches} current={param(query.batch)} blank="All batches"/>
          <Select name="domain" label="Domain" choices={data.domains} current={param(query.domain)} blank="All domains"/></>}
        <Input name="q" label={section==="weekly-tracking"?"Student name or ID":"Search"} value={param(query.q)}/>
        {section==="weekly-tracking"&&<Select name="status" label="Submission status" choices={makeChoices(["not_submitted","submitted","revisions","eligible","approved"])} blank="All statuses" current={param(query.status)}/>}
        <button className="button button-primary button-sm">Apply Filters</button>
        {section==="weekly-tracking"&&<a className="button button-outline button-sm" href={"/admin/academic-export?"+search}>Export Weekly Status CSV</a>}
      </form>}
    {editor&&<><CurriculumForm section={section} data={data} row={id?data.rows[0]:{}}/>
      {!id&&<CurriculumRows section={section} rows={data.rows}/>}</>}
    {section==="weekly-tracking"&&<Weekly rows={data.rows} detail={Boolean(id)} writable={writable}/>}
    {section==="submissions"&&<Assessments data={data} query={query}/>}
    {section==="notifications"&&<Notifications data={data} writable={writable}/>}
    {section==="support"&&<Inbox data={data} query={query} detail={Boolean(id)}/>}
    {!id&&data.total>15&&<nav className="admin-buttons" aria-label="Record pages">
      {page>1&&<Link href={"?"+previous}>Previous</Link>}<span>Page {page} of {Math.ceil(data.total/15)}</span>
      {page*15<data.total&&<Link href={"?"+next}>Next</Link>}</nav>}
  </>;
}
