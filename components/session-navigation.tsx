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
    sequence = useRef(0);
  useLayoutEffect(() => {
    delete document.documentElement.dataset.navigationPending;
  }, [state]);
  useEffect(() => {
    let alive = true;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      const request = ++sequence.current;
      document.documentElement.dataset.navigationPending = "true";
      try {
        const response = await fetch("/api/navigation", {
          cache: "no-store",
          credentials: "same-origin",
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw Error("Session unavailable");
        const next = (await response.json()) as NavigationState;
        if (alive && request === sequence.current) {
          setState(next);
          const destination = next.kind === "public" && courseWorkspacePath(path)
            ? "/courses" : workspaceRedirect(next, path);
          if (destination) router.replace(destination);
        }
      } catch {
        if (alive && request === sequence.current)
          setState({ kind: "loading", key: "unavailable" });
      } finally {
        refreshing = false;
      }
    };
    const hide = () => {
      document.documentElement.dataset.navigationPending = "true";
    };
    const show = () => {
      void refresh();
    };
    const visible = () => {
      if (document.visibilityState === "visible") show();
    };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    window.addEventListener("focus", show);
    document.addEventListener("visibilitychange", visible);
    // Revalidate cached App Router layouts and cross-tab authentication on every route.
    void refresh();
    return () => {
      alive = false;
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      window.removeEventListener("focus", show);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [path, router]);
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
