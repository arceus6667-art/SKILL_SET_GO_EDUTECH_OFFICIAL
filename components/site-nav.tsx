"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { ArrowUpRight, Menu, Moon, Sun, X } from "lucide-react";
import { useRef, useState } from "react";
import { navigation } from "@/lib/content";
import { Button } from "@/components/ui/button";

export function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  return <Button type="button" variant="outline" size="icon" aria-label="Toggle light and dark theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
    <Moon className="light-icon" size={17} aria-hidden="true" /><Sun className="dark-icon" size={17} aria-hidden="true" />
  </Button>;
}

export function SiteNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const links = (onClick?: () => void) => navigation.map(({ href, label }) => {
    const exact = pathname === href;
    const active = exact || (href !== "/" && pathname.startsWith(href + "/"));
    return <Link key={href} href={href} aria-current={exact ? "page" : undefined} data-active={active} onClick={onClick}>{label}</Link>;
  });

  return <>
    <nav className="desktop-nav" aria-label="Main navigation">{links()}</nav>
    <div className="header-actions">
      <ThemeSwitch />
      <Link className="desktop-signin" href="/login">Sign In</Link>
      <Button asChild variant="accent" size="sm" className="desktop-start"><Link href="/register">Get Started <ArrowUpRight size={15} aria-hidden="true" /></Link></Button>
      <Button ref={trigger} type="button" className="mobile-trigger" size="icon" variant="outline" aria-label={open ? "Close navigation" : "Open navigation"} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</Button>
    </div>
    <nav id="mobile-navigation" className="mobile-nav" aria-label="Mobile navigation" hidden={!open} onKeyDown={(event) => {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    }}>
      {links(() => setOpen(false))}
      <Link href="/login" onClick={() => setOpen(false)}>Sign In</Link>
      <Button asChild variant="accent" size="sm"><Link href="/register" onClick={() => setOpen(false)}>Get Started</Link></Button>
    </nav>
  </>;
}
