import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { information, name, navigation, tagline } from "@/lib/content";
import { contactContent } from "@/lib/cms";
import { SiteNav } from "@/components/site-nav";

export function Brand() {
  return <Link href="/" className="brand" aria-label={name + " home"}>
    <Image src="/logo.webp" alt="" width={46} height={46} className="brand-logo" />
    <span><strong>Skill Set Go</strong><small>Edutech</small></span>
  </Link>;
}

export function SiteHeader() {
  return <header className="site-header">
    <div className="frame header-inner"><Brand /><SiteNav /></div>
  </header>;
}

export async function SiteFooter() {
  const social = (await contactContent()).social.filter((link) => link.href);
  return <footer className="site-footer">
    <div className="frame">
      <div className="footer-columns">
        <div><Brand /><p className="footer-description">Virtual internships and professional learning built around guided projects and verifiable credentials.</p>
          {social.length > 0 && <ul className="social-links">{social.map(({ label, href }) => <li key={label}><a href={href}>{label} <ArrowUpRight size={14} aria-hidden="true" /></a></li>)}</ul>}
        </div>
        <nav aria-label="Explore"><h2>Explore</h2><ul>{navigation.slice(1).map(({ label, href }) => <li key={href}><Link href={href}>{label === "Verify" ? "Verify credentials" : label}</Link></li>)}</ul></nav>
        <nav aria-label="Information"><h2>Information</h2><ul>{information.map(({ href, label }) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul></nav>
      </div>
      <div className="footer-bottom"><span>© {name}</span><span>{tagline}</span></div>
    </div>
  </footer>;
}
