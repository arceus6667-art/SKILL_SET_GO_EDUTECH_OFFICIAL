"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bell, BookOpen, CalendarDays, ClipboardCheck, ClipboardList, CreditCard, FileBadge, Globe, Inbox, LayoutGrid, LifeBuoy, Mail, MessagesSquare, Settings, UserRound, Users } from "lucide-react";
import { adminHref, modules } from "@/lib/admin/modules";

const icons = [LayoutGrid, Users, ClipboardCheck, CalendarDays, Activity, UserRound, ClipboardList, ClipboardCheck,
  BookOpen, Inbox, FileBadge, CreditCard, MessagesSquare, Bell, LifeBuoy, Mail, Globe, Settings];

export function AdminNav({ links, unread }: { links: (typeof modules)[number][]; unread: number }) {
  const pathname = usePathname();
  return <nav aria-label="Administration modules">
    {links.map(([slug, label]) => {
      const href = adminHref(slug);
      const active = pathname === href || (slug !== "overview" && pathname.startsWith(href + "/"));
      const Icon = icons[modules.findIndex(([key]) => key === slug)];
      return <Link key={slug} href={href} aria-current={active ? "page" : undefined}
        onClick={event => event.currentTarget.closest("details")?.removeAttribute("open")}>
        <Icon size={16} aria-hidden="true" />{label}
        {slug === "support" && unread > 0 && <small className="admin-support-count" aria-label={unread + " unread conversations"}>{unread}</small>}
      </Link>;
    })}
  </nav>;
}
