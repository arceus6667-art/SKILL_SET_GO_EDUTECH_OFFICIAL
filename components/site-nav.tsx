"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { ArrowUpRight, Menu, Moon, Sun, X } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigationSession } from "@/components/session-navigation";
import { workspaceHome } from "@/lib/navigation-model";
import { courseTabs } from "@/lib/course-navigation";
import { coursePortal } from "@/lib/course-model";
import { signOut } from "@/app/login/actions";
import { navigation } from "@/lib/content";
import { Button } from "@/components/ui/button";

export function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label="Toggle light and dark theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Moon className="light-icon" size={17} aria-hidden="true" />
      <Sun className="dark-icon" size={17} aria-hidden="true" />
    </Button>
  );
}

function PublicSiteNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const links = (onClick?: () => void) =>
    navigation.map(({ href, label }) => {
      const exact = pathname === href;
      const active = exact || (href !== "/" && pathname.startsWith(href + "/"));
      return (
        <Link
          key={href}
          href={href}
          aria-current={exact ? "page" : undefined}
          data-active={active}
          onClick={onClick}
        >
          {label}
        </Link>
      );
    });

  return (
    <>
      <nav className="desktop-nav" aria-label="Main navigation">
        {links()}
      </nav>
      <div className="header-actions">
        <ThemeSwitch />
        <Link className="desktop-signin" href="/login">
          Sign In
        </Link>
        <Button asChild variant="accent" size="sm" className="desktop-start">
          <Link href="/register">
            Get Started <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </Button>
        <Button
          ref={trigger}
          type="button"
          className="mobile-trigger"
          size="icon"
          variant="outline"
          aria-label={open ? "Close navigation" : "Open navigation"}
          aria-expanded={open}
          aria-controls="mobile-navigation"
          onClick={() => setOpen(!open)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </Button>
      </div>
      <nav
        id="mobile-navigation"
        className="mobile-nav"
        aria-label="Mobile navigation"
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            trigger.current?.focus();
          }
        }}
      >
        {links(() => setOpen(false))}
        <Link href="/login" onClick={() => setOpen(false)}>
          Sign In
        </Link>
        <Button asChild variant="accent" size="sm">
          <Link href="/register" onClick={() => setOpen(false)}>
            Get Started
          </Link>
        </Button>
      </nav>
    </>
  );
}

export function SiteNav() {
  const session = useNavigationSession(),
    path = usePathname();
  if (session.kind === "loading")
    return (
      <div
        className="session-navigation"
        role="status"
        aria-label="Checking session navigation"
      />
    );
  if (session.kind === "public")
    return (
      <div className="session-navigation public-header-panel" key={session.key}>
        <PublicSiteNav />
      </div>
    );
  const links =
    session.kind === "course"
      ? courseTabs.map((tab) => ({
          label: tab.label,
          href: coursePortal + "?tab=" + tab.id,
        }))
      : session.kind === "admin"
        ? [
            { label: "Dashboard", href: "/admin" },
            { label: "Course management", href: "/admin/courses" },
            { label: "Assessment operations", href: "/admin/courses/exam" },
            { label: "Store fulfillment", href: "/admin/courses/store" },
          ]
        : session.kind === "reviewer"
          ? [
              { label: "Reviewer workspace", href: "/staff/review" },
              { label: "Course management", href: "/admin/courses" },
              { label: "Assessment operations", href: "/admin/courses/exam" },
              { label: "Store fulfillment", href: "/admin/courses/store" },
            ]
          : [
              {
                label:
                  session.kind === "registration"
                    ? "Complete registration"
                    : session.kind === "mfa"
                      ? "Verify staff access"
                      : "My workspace",
                href: workspaceHome(session),
              },
            ];
  const hasCourseTabs = path === coursePortal && session.kind === "course";
  return (
    <div
      className="session-navigation workspace-header-panel"
      key={session.key + session.kind}
    >
      {!hasCourseTabs && (
        <nav
          className="workspace-header-links"
          aria-label="Workspace navigation"
        >
          {links.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
        </nav>
      )}
      <div className="workspace-header-account">
        <ThemeSwitch />
        <form action={signOut}>
          <Button variant="outline">Sign out</Button>
        </form>
      </div>
    </div>
  );
}
