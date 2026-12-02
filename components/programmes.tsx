"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, CircuitBoard, Clock3, Code2, LayoutTemplate, Monitor, Network, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { categories, type Programme } from "@/lib/content";
import type { Batch } from "@/lib/batch";
import { useBatchPhase } from "@/components/batch-clock";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const categoryIcons = {
  "Data & Intelligence": BarChart3,
  "Software Development": Code2,
  "Infrastructure & Security": ShieldCheck,
  "Product & Design": LayoutTemplate,
  "Business & Technology": Network,
  "Engineering": CircuitBoard,
};

export function ProgrammeGrid({ programmes, batch, filterable = false }: { programmes: readonly Programme[]; batch: Batch | null; filterable?: boolean }) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const status = useBatchPhase(batch);
  const query = search.trim().toLowerCase();
  const visible = programmes.filter((item) => (filter === "all" || item.category === filter) && (item.title + " " + item.summary).toLowerCase().includes(query));

  return <>
    {filterable && <div className="programme-filter">
      <label htmlFor="programme-search">Search programmes</label>
      <input id="programme-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name" />
      <label htmlFor="programme-category">Filter by category</label>
      <select id="programme-category" value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="all">All categories</option>{categories.map((category) => <option key={category}>{category}</option>)}
      </select>
      <span role="status">{visible.length} {visible.length === 1 ? "programme" : "programmes"}</span>
    </div>}
    {visible.length ? <div className="programme-grid">{visible.map((item) => {
      const Icon = categoryIcons[item.category] ?? Monitor;
      const enrollment = !item.enrollmentEnabled || status === "closed" || status === "started" ? "Closed"
        : status === "open" ? "Open" : status === "scheduled" ? "Opening soon" : "View availability";
      return <Card key={item.slug} className="programme-card">
        <div className="programme-top"><span className="programme-icon"><Icon size={21} strokeWidth={1.65} aria-hidden="true" /></span><span className="status" data-open={enrollment === "Open"}><i />{enrollment}</span></div>
        <p className="programme-category">{item.category}</p>
        <h3>{item.title}</h3>
        <p className="programme-summary">{item.summary}</p>
        <div className="programme-meta"><span><Clock3 size={15} aria-hidden="true" />{item.duration}</span><span><Monitor size={15} aria-hidden="true" />{item.delivery}</span></div>
        <div className="programme-actions">
          <Button asChild size="sm"><Link href={"/register?domain=" + item.slug}>{enrollment === "Closed" ? "Enrollment closed" : "Enroll Now"}<span className="sr-only"> for {item.title}</span></Link></Button>
          <Button asChild variant="ghost" size="sm"><Link href={"/internships/" + item.slug}>Details<span className="sr-only"> for {item.title}</span><ArrowRight size={15} aria-hidden="true" /></Link></Button>
        </div>
      </Card>;
    })}</div> : <Card className="empty"><p>No programmes match your filters.</p>{filterable && <Button type="button" size="sm" variant="outline" onClick={() => { setFilter("all"); setSearch(""); }}>Clear filters</Button>}</Card>}
  </>;
}
