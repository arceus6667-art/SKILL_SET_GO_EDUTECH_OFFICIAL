"use client";
import { createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { coursePortal } from "@/lib/course-model";
import { courseTab, courseTabs, type CourseTab } from "@/lib/course-navigation";

const Context = createContext<{ active: CourseTab; visited: CourseTab[] } | null>(null);
export const useCourseWorkspace = () => useContext(Context);

export function CourseWorkspace({ initialTab, children }: { initialTab: CourseTab; children: React.ReactNode }) {
  const [state, setState] = useState({ active: initialTab, visited: [initialTab] });
  const [refreshing, startRefresh] = useTransition();
  const refreshedAt = useRef(0);
  const router = useRouter();
  useEffect(() => {
    refreshedAt.current = Date.now();
    const resume = () => {
      const active = courseTab(new URL(location.href).searchParams.get("tab"));
      setState(old => ({ active, visited: old.visited.includes(active) ? old.visited : [...old.visited, active] }));
    };
    window.addEventListener("popstate", resume);
    return () => window.removeEventListener("popstate", resume);
  }, []);
  function navigate(event: React.MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    const anchor = (event.target as Element).closest("a");
    if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin || url.pathname !== coursePortal || !url.searchParams.has("tab")) return;
    event.preventDefault();
    const active = courseTab(url.searchParams.get("tab"));
    window.history.pushState(null, "", url);
    setState(old => ({ active, visited: old.visited.includes(active) ? old.visited : [...old.visited, active] }));
    requestAnimationFrame(() => {
      const target = url.hash ? document.getElementById(decodeURIComponent(url.hash.slice(1))) : document.getElementById(`course-panel-${active}`);
      target?.focus({ preventScroll: true });
      if (url.hash) target?.scrollIntoView({ block: "start" });
      else window.scrollTo({ top: 0, behavior: "instant" });
    });
    // Only stale status needs a background round trip; switching never waits for it.
    if (Date.now() - refreshedAt.current > 60000) {
      refreshedAt.current = Date.now();
      startRefresh(() => router.refresh());
    }
  }
  return <Context.Provider value={state}><div onClickCapture={navigate}>
    {refreshing && <p className="course-refresh-status" role="status">Updating saved status…</p>}
    {children}
  </div></Context.Provider>;
}

export function CoursePanel({ id, children }: { id: CourseTab; children: React.ReactNode }) {
  const workspace = useCourseWorkspace();
  if (!workspace || !workspace.visited.includes(id)) return null;
  return <section id={`course-panel-${id}`} aria-label={courseTabs.find(tab => tab.id === id)?.label} tabIndex={-1} hidden={workspace.active !== id}>{children}</section>;
}

export function CourseProgressSummary({ children }: { children: React.ReactNode }) {
  const workspace = useCourseWorkspace();
  return <div hidden={workspace?.active !== "home" && workspace?.active !== "progress"}>{children}</div>;
}
