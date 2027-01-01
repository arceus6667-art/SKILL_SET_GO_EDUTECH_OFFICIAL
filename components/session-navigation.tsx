"use client";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  authTransitionPath,
  courseWorkspacePath,
  workspaceRedirect,
  type NavigationState,
} from "@/lib/navigation-model";
const Context = createContext<NavigationState>({
  kind: "loading",
  key: "loading",
});
export const useNavigationSession = () => useContext(Context);
export function SessionNavigationProvider({
  initial,
  children,
}: {
  initial: NavigationState;
  children: React.ReactNode;
}) {
  const path = usePathname(),
    router = useRouter(),
    [state, setState] = useState(initial),
    sequence = useRef(0),
    mountedPath = useRef<string | null>(null),
    lastChecked = useRef(0);
  useLayoutEffect(() => {
    delete document.documentElement.dataset.navigationPending;
  }, [state]);
  useEffect(() => {
    let alive = true;
    let refreshing = false;
    const refresh = async (blocking: boolean, force: boolean) => {
      if (refreshing) return;
      if (!force && Date.now() - lastChecked.current < 15000) return;
      refreshing = true;
      const request = ++sequence.current;
      if (blocking) document.documentElement.dataset.navigationPending = "true";
      try {
        const response = await fetch("/api/navigation", {
          cache: "no-store",
          credentials: "same-origin",
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw Error("Session unavailable");
        const next = (await response.json()) as NavigationState;
        lastChecked.current = Date.now();
        if (alive && request === sequence.current) {
          setState(next);
          const destination = next.kind === "public" && courseWorkspacePath(path)
            ? "/courses" : workspaceRedirect(next, path);
          if (destination) router.replace(destination);
        }
      } catch {
        if (alive && request === sequence.current && blocking)
          setState({ kind: "loading", key: "unavailable" });
      } finally {
        refreshing = false;
        if (blocking) delete document.documentElement.dataset.navigationPending;
      }
    };
    const hide = () => {
      document.documentElement.dataset.navigationPending = "true";
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void refresh(true, true);
    };
    const onFocus = () => {
      void refresh(false, false);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh(false, false);
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const isInitialMount = mountedPath.current === null;
    mountedPath.current = path;
    if (isInitialMount && initial.kind !== "loading") {
      lastChecked.current = Date.now();
    } else {
      // Revalidate cached App Router layouts across client-side navigations or unknown initial state.
      void refresh(initial.kind === "loading", true);
    }
    return () => {
      alive = false;
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initial.kind, path, router]);
  const destination = state.kind === "public" && courseWorkspacePath(path)
    ? "/courses" : workspaceRedirect(state, path);
  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);
  return (
    <Context.Provider
      value={
        authTransitionPath(path) ? { kind: "loading", key: "callback" } : state
      }
    >
      {destination ? <p role="status">Opening your workspace…</p> : children}
    </Context.Provider>
  );
}

export function SessionHeader({ children }: { children: React.ReactNode }) {
  const session = useNavigationSession();
  const path = usePathname();
  if (session.kind === "loading" || session.kind === "course" ||
      session.kind === "registration" || path==='/student' || path.startsWith('/student/') || courseWorkspacePath(path)) return null;
  return children;
}

export function SessionPageContent({ children }: { children: React.ReactNode }) {
  return useNavigationSession().kind === "public"
    ? <div className="public-content-panel">{children}</div>
    : children;
}
export function PublicNavigationOnly({
  children,
}: {
  children: React.ReactNode;
}) {
  return useNavigationSession().kind === "public" ? (
    <div className="public-footer-panel">{children}</div>
  ) : null;
}
