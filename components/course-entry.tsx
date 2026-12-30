import Link from "next/link";
import Image from "next/image";
import {
  ArrowUpRight,
  Check,
  Clock3,
  GraduationCap,
} from "lucide-react";
import { GoogleSignIn } from "@/components/auth/forms";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { coursePortal, externalProvidersSummary } from "@/lib/course-model";
import { courseSession, getPowerBi } from "@/lib/course-data";
import { hasGateway } from "@/lib/supabase/server";

export async function CourseEntry() {
  const [course, { user }] = await Promise.all([getPowerBi(), courseSession()]);
  return (
    <section className="frame section course-area">
      <p className="eyebrow">Courses / Applied analytics</p>
      <div className="course-entry-grid">
        <div>
          <span className="course-symbol">
            <Image
              src="/power-bi.svg"
              alt="Microsoft Power BI"
              width={30}
              height={40}
              unoptimized
            />
          </span>
          <h1>
            Power BI
            <br />
            Applied Analytics
          </h1>
          <p className="section-intro">
            Turn data into decisions. Build your Power BI skills through guided
            learning, practical assignments and a final dashboard assessment.
          </p>
          <div className="course-facts">
            <span>
              <Clock3 size={17} aria-hidden="true" />
              28 estimated learning hours
            </span>
            <span>
              <GraduationCap size={18} aria-hidden="true" />
              Issued by Skill Set Go Edutech
            </span>
          </div>
        </div>
        <Card className="course-entry-card">
          <p className="eyebrow">Your learning workspace</p>
          <h2>
            One course.
            <br />
            Four milestones.
          </h2>
          <ul>
            {[
              externalProvidersSummary(course?.config),
              "Three practical assignments",
              "30 questions + a dashboard operation",
              "Progress saved to your Google account",
            ].map((text) => (
              <li key={text}>
                <Check size={17} aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
          {user?.email_confirmed_at && course ? (
            <Button asChild variant="accent">
              <Link href={coursePortal}>
                Open course portal <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <GoogleSignIn
              enabled={hasGateway && Boolean(course)}
              returnTo={coursePortal}
            />
          )}
          <small>
            {course
              ? "Complete your registration and confirm your certificate name before opening course links. Your course enrollment is separate from internships."
              : "Course sign-in is temporarily unavailable. Please try again shortly."}
          </small>
        </Card>
      </div>
      <div className="course-entry-notes">
        <h2>Learn. Apply. Demonstrate.</h2>
        <p>
          Complete each external course with its listed provider, then upload
          its certificate for review. All three approved practical assignments
          count as one milestone. A passed final assessment completes the
          fourth.
        </p>
        <p>
          External course access follows each provider’s policies. Skill Set Go
          Edutech issues the program credential after completion requirements
          are met.
        </p>
      </div>
    </section>
  );
}
