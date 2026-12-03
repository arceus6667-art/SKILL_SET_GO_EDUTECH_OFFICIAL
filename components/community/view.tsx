import Link from "next/link";
import { cell, dateIst, list } from "@/lib/admin/academic";
import { param, uuid, type Query, type Row } from "@/lib/admin/data";
import { sessionDb } from "@/lib/supabase/server";
import { CommunityForm } from "./form";
import "./community.css";

function Reason({label,max=450}:{label:string;max?:number}) {
  return <label>{label}<textarea name="message" rows={2} maxLength={max} required minLength={2}/></label>;
}
export async function CommunityView({query,staff=false,enrollment}:{query:Query;staff?:boolean;enrollment?:string}) {
  const db=await sessionDb();
  const tab=staff&&["reports","restrictions"].includes(param(query.tab))?param(query.tab):"channels";
  const page=Math.min(3330,Math.max(1,Math.trunc(Number(param(query.communityPage)))||1));
  const response=await db?.rpc("ssg_community",{op:"read",v:{channel:uuid(query.channel),enrollment,tab,offset:(page-1)*30}}).abortSignal(AbortSignal.timeout(10000));
  const data=response?.data as Row|undefined;
  if(data?.status!=="ok") return <p className="community-card" role="alert">Community is temporarily unavailable for this enrollment.</p>;
  const channel=cell(data.channel);
  const formProps={channel,enrollment};
  const link=(options:Record<string,string>)=>"?" + new URLSearchParams({...(!staff&&enrollment?{enrollment,view:"community"}:{}),...options});
  return <section className="community-card">
    <h2>{staff?"Community Management":"Student Community"}</h2>
    <p className="community-notice">Authorized administrators can access community conversations for academic support and moderation. Keep private support matters in your Support inbox.</p>
    {staff&&<nav className="community-nav" aria-label="Community sections">
      {[["channels","All Channels"],["reports","Message Reports"],["restrictions","Account Restrictions"]].map(([key,label])=>
        <Link className="button button-outline button-sm" key={key} href={link({tab:key})} aria-current={key===tab?"page":undefined}>{label}</Link>)}
    </nav>}
    {tab==="channels"&&<div className="community-split">
      <nav className="community-nav community-channels" aria-label="Channels">{list(data.channels).map(c=>
        <Link className="button button-outline button-sm" key={cell(c.id)} href={link({channel:cell(c.id)})} aria-current={c.id===channel?"page":undefined}>{cell(c.label)}</Link>)}</nav>
      <div className="community-thread">
        <h3>{cell(list(data.channels).find(c=>c.id===channel)?.label)}</h3><p>Saved conversation · 30 messages per page</p>
        <div className="community-messages">{!list(data.messages).length&&<p>No messages in this channel yet.</p>}
        {list(data.messages).map(m=><article className="community-message" key={cell(m.id)}>
          <div><strong>{cell(m.name)}</strong> · <time>{dateIst(m.created_at)}</time></div>
          <p>{m.removed_at?"Message removed by moderation.":cell(m.body)}</p>
          {!m.removed_at&&<details><summary>{staff?"Moderate":"Report message"}</summary>
            <CommunityForm {...formProps} op={staff?"remove":"report"} id={cell(m.id)} label={staff?"Remove Message":"Send Report"}><Reason label="Reason"/></CommunityForm>
          </details>}
        </article>)}</div>
        <nav className="community-nav" aria-label="Message pages">
          {page>1&&<Link href={link({channel,communityPage:String(page-1)})}>Newer messages</Link>}
          {page*30<Number(data.total)&&<Link href={link({channel,communityPage:String(page+1)})}>Older messages</Link>}
        </nav>
        <CommunityForm {...formProps} op="post" label="Post Message"><Reason label="Message" max={2400}/></CommunityForm>
      </div>
    </div>}
    {tab==="reports"&&<div className="community-messages">
      {!list(data.reports).length&&<p>No message reports.</p>}
      {list(data.reports).map(r=><article className="community-message" key={cell(r.id)}>
        <strong>{cell(r.reporter)} · {dateIst(r.created_at)}</strong><p>{cell(r.reason)}</p>
        <blockquote>{cell(r.body)}</blockquote>
        {r.resolved_at?<p>Resolved {dateIst(r.resolved_at)}</p>:<>
          <CommunityForm op="resolve_report" {...formProps} id={cell(r.id)} label="Resolve Report"/>
          <CommunityForm op="remove" {...formProps} id={cell(r.message_id)} label="Remove Message"><Reason label="Removal reason"/></CommunityForm>
        </>}
      </article>)}
    </div>}
    {tab==="restrictions"&&<>
      <CommunityForm {...formProps} op="restrict" label="Restrict Posting">
        <label>Student account UUID<input name="id" required/></label>
        <label>Restriction ends (IST)<input name="until" required type="datetime-local"/></label><Reason label="Reason"/>
      </CommunityForm>
      <div className="community-messages">{!list(data.restrictions).length&&<p>No posting restrictions.</p>}
      {list(data.restrictions).map(r=><article className="community-message" key={cell(r.id)}><strong>{cell(r.display_name)}</strong>
        <p>{cell(r.reason)} · Ends {dateIst(r.ends_at)}</p>
        {r.revoked_at?<p>Lifted {dateIst(r.revoked_at)}</p>:<CommunityForm {...formProps} op="lift" id={cell(r.id)} label="Lift Restriction"/>}
      </article>)}</div>
    </>}
  </section>;
}
