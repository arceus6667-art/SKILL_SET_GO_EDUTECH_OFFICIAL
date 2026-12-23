import { createRoot } from "react-dom/client";
import Link from "next/link";
import { ThemeProvider } from "next-themes";
import { InternshipPdfReader } from "../../components/internship-pdf-reader";
import { InternshipPortal } from "../../components/internship-portal";
import { InternshipAdmin } from "../../components/internship-admin";
declare global {
  interface Window {
    INTERNSHIP_FIXTURE: {
      reader?: { title: string; url: string };
      staff: boolean;
      state: unknown;
    };
  }
}
const fixture = window.INTERNSHIP_FIXTURE;
// This loopback-only transport supplies fixture identities; components and SQL are real.
createRoot(document.getElementById("root")!).render(
  <ThemeProvider attribute="class">
    <p
      style={{
        padding: 12,
        margin: 0,
        background: "#fff1cd",
        color: "#14283f",
      }}
    >
      LOCAL QA · Fictional accounts · No real payments, emails or credentials.{" "}
      <Link href="/fixture/student">Student</Link> ·{" "}
      <Link href="/fixture/admin">Admin</Link>
    </p>
    {fixture.staff && (
      <button
        className="button button-outline"
        onClick={() =>
          void fetch("/fixture/clock-complete", { method: "POST" }).then(() =>
            window.location.reload(),
          )
        }
      >
        Advance isolated test clock to completion
      </button>
    )}
    {fixture.reader ? (
      <InternshipPdfReader {...fixture.reader} />
    ) : fixture.staff ? (
      <InternshipAdmin
        initial={
          fixture.state as Parameters<typeof InternshipAdmin>[0]["initial"]
        }
      />
    ) : (
      <InternshipPortal
        initial={
          fixture.state as Parameters<typeof InternshipPortal>[0]["initial"]
        }
      />
    )}
  </ThemeProvider>,
);
