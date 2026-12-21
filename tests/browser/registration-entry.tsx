/* eslint-disable @next/next/no-img-element -- The isolated UI fixture has no Next image server. */
import Link from "next/link";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import {
  SessionNavigationProvider,
  PublicNavigationOnly,
  SessionHeader,
} from "../../components/session-navigation";
import { SiteNav } from "../../components/site-nav";
import { CourseRegistrationForm } from "../../components/course-registration";
import { CourseTabs } from "../../components/course-tabs";
import { AuthTransit } from "../../components/auth/transit";
import type { NavigationState } from "../../lib/navigation-model";
import { courseRegistration, type RegistrationState } from "../../lib/course-registration";
declare global {
  interface Window {
    REGISTRATION_FIXTURE: {
      nav: NavigationState;
      registration: RegistrationState | null;
      view: string;
    };
  }
}
const data = window.REGISTRATION_FIXTURE;
createRoot(document.getElementById("root")!).render(
  <ThemeProvider attribute="class">
    <SessionNavigationProvider initial={data.nav}>
      <SessionHeader><header className="site-header">
        <div className="frame header-inner">
          <Link className="brand" href="/">
            <img src="/logo.webp" width="46" height="46" alt="Skill Set Go" />
            <span>
              <strong>Skill Set Go</strong>
              <small>Edutech</small>
            </span>
          </Link>
          <SiteNav />
        </div>
      </header></SessionHeader>
      <main id="main" className="frame course-area course-workspace">
        <p className="eyebrow">
          LOCAL QA · FIXTURE AUTH · NOT GOOGLE OR LIVE STAFF LOGIN
        </p>
        {data.view === "callback" ? (
          <AuthTransit />
        ) : data.view === "registration" && data.registration ? (
          <>
            <h1>Complete your registration</h1>
            <p>Power BI Applied Analytics · Skill Set Go Edutech</p>
            <CourseRegistrationForm initial={data.registration} />
          </>
        ) : data.view === "portal" ? (
          <>
            <h1>Welcome, {data.registration?.name}</h1>
            <CourseTabs active="home" />
            <p>Your Power BI course Home. Registration is saved.</p>
            <Link href={`${courseRegistration}?edit=1`}>Edit registration details</Link>
            <form action="/fixture/logout" method="post"><button>Sign out of portal</button></form>
          </>
        ) : (
          <>
            <h1>
              {data.view === "admin"
                ? "Administration workspace"
                : "Public page"}
            </h1>
            <p>
              This local harness uses the actual navigation, registration and
              callback components against migrated database rules.
            </p>
          </>
        )}
        <details style={{ marginTop: "2rem" }}>
          <summary>Local QA controls</summary>
          <form action="/fixture/login" method="post">
            <button name="account" value="learner">
              Use test student account
            </button>
            <button name="account" value="admin">
              Use test admin account
            </button>
          </form>
          <form action="/fixture/fail-once" method="post">
            <button>Simulate one registration save failure</button>
          </form>
          <Link href="/courses">Open public Courses page directly</Link>
        </details>
      </main>
      <PublicNavigationOnly>
        <footer className="site-footer">
          <p>Public footer — signed-out visitors only</p>
        </footer>
      </PublicNavigationOnly>
    </SessionNavigationProvider>
  </ThemeProvider>,
);
