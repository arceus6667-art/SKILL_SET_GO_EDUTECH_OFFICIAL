"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCourseAcademic } from "@/components/course-academic-status";
import { coursePortal, type ExternalCourse } from "@/lib/course-model";

export function CourseExternal2Notice({
  enrollmentId,
  course,
}: {
  enrollmentId: string;
  course: ExternalCourse;
}) {
  const academic = useCourseAcademic();
  const liveExternal2 = academic?.status?.submissions?.find(
    (item) => item.slot === "external_2",
  );
  const completedLive =
    liveExternal2?.status === "approved" ||
    liveExternal2?.status === "pending_review";

  const key = `ssg-ext2-alt-notice:${enrollmentId}:${course.url}`;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        if (window.sessionStorage.getItem(key)) setDismissedKey(key);
      } catch {}
      setLoadedKey(key);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [key]);

  const dismiss = useCallback(() => {
    try {
      window.sessionStorage.setItem(key, "1");
    } catch {}
    setDismissedKey(key);
  }, [key]);

  const visible = !completedLive && loadedKey === key && dismissedKey !== key;

  useEffect(() => {
    if (!visible) return;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, dismiss]);

  if (!visible) return null;

  const hours = Math.floor(course.minutes / 60);
  const mins = course.minutes % 60;

  return (
    <div
      className="course-notice-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <Card
        ref={dialogRef}
        className="course-notice-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="external2-notice-title"
        aria-describedby="external2-notice-body"
        tabIndex={-1}
      >
        <div className="course-notice-header">
          <p className="eyebrow">Milestone 02 update</p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="course-notice-close"
            aria-label="Close update notice"
            onClick={dismiss}
          >
            <X size={19} aria-hidden="true" />
          </Button>
        </div>
        <h2 id="external2-notice-title">
          Alternative course for External Certificate 2
        </h2>
        <p id="external2-notice-body">
          Because the Infosys Springboard platform is currently not working,
          students who have not completed External Certificate 2 can complete
          this alternative course on {course.provider}:
        </p>
        <div className="course-notice-course">
          <span className="eyebrow">
            {course.provider} · {hours} h {mins} min
          </span>
          <strong>{course.title}</strong>
        </div>
        <p>
          Complete this course and upload your completion certificate under
          Milestone 02 in Your Progress.
        </p>
        <div className="course-notice-actions">
          <Button asChild variant="accent">
            <a href={course.url} target="_blank" rel="noopener noreferrer">
              Open on {course.provider}{" "}
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          </Button>
          <Button asChild variant="outline">
            <Link
              href={`${coursePortal}?tab=progress#external_2`}
              prefetch={false}
              onClick={dismiss}
            >
              Go to Milestone 02
            </Link>
          </Button>
          <Button type="button" variant="ghost" onClick={dismiss}>
            Dismiss
          </Button>
        </div>
      </Card>
    </div>
  );
}
