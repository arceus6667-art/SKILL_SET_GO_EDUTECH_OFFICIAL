"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { academicRevision, type AcademicStatus } from "@/lib/course-academic";

const Context = createContext<{
  status: AcademicStatus | null;
  refresh: () => Promise<void>;
  error: string;
} | null>(null);
export const useCourseAcademic = () => useContext(Context);

export function CourseAcademicProvider({
  initial,
  children,
}: {
  initial: AcademicStatus | null;
  children: React.ReactNode;
}) {
  const [status, setStatus] = useState(initial),
    [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const revision = useRef(academicRevision(initial)),
    running = useRef<Promise<void> | null>(null),
    lastRefresh = useRef(0);
  const router = useRouter();
  const [, startTransition] = useTransition();
  const refresh = useCallback(() => {
    if (running.current) return running.current;
    running.current = (async () => {
      try {
        const response = await fetch("/api/courses/status", {
          cache: "no-store",
        });
        if (!response.ok)
          throw Error(
            "Your saved results could not be refreshed. Please retry.",
          );
        const fresh = (await response.json()) as AcademicStatus;
        const next = academicRevision(fresh);
        lastRefresh.current = Date.now();
        setStatus(fresh);
        setError("");
        if (next !== revision.current) {
          revision.current = next;
          if (fresh.exam?.status === "finalized")
            setNotice(
              `Your final assessment result was updated: ${fresh.exam.total_marks}/100. ${fresh.credential?.status === "valid" ? "Your certificate is ready to download from Home." : "Open Home to review the outcome and certificate requirements."}`,
            );
          startTransition(() => router.refresh());
        }
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Please retry loading your results.",
        );
      }
    })().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [router]);
  useEffect(() => {
    const update = (force = false) => {
      if (document.visibilityState !== "visible") return;
      if (!force && Date.now() - lastRefresh.current < 10000) return;
      void refresh();
    };
    if (initial) lastRefresh.current = Date.now();
    else update(true);
    const timer = setInterval(() => update(true), 45000);
    const onFocus = () => update(false);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [initial, refresh]);
  return (
    <Context.Provider value={{ status, refresh, error }}>
      {notice && (
        <div className="course-result-notice" role="status">
          <p>{notice}</p>
          <Button variant="ghost" size="sm" onClick={() => setNotice("")}>
            Dismiss
          </Button>
        </div>
      )}
      {children}
    </Context.Provider>
  );
}

export function CourseResultSummary({
  pendingOnly = false,
}: {
  pendingOnly?: boolean;
}) {
  const context = useCourseAcademic(),
    exam = context?.status?.exam;
  if (
    !exam ||
    exam.status === "in_progress" ||
    (pendingOnly && exam.status !== "under_review")
  )
    return null;
  return (
    <Card className="course-panel">
      <h2>
        {exam.status === "finalized"
          ? "Your published result"
          : "Assessment submitted"}
      </h2>
      <p>
        Questions: <strong>{exam.mcq_marks ?? "Unavailable"}/60</strong>
      </p>
      {exam.status === "finalized" ? (
        <>
          <p>
            Dashboard: {exam.operation_marks}/40 · Final total:{" "}
            <strong>{exam.total_marks}/100</strong>
          </p>
          <p>
            <strong>
              {(exam.total_marks ?? 0) >= 70 && !exam.dashboard_missing
                ? "Passed"
                : "Not passed"}
            </strong>
            {exam.dashboard_missing
              ? " — practical review was recorded as incomplete. Staff must correct and republish the assessed marks before a certificate can be issued."
              : ""}
          </p>
          <p>{exam.feedback}</p>
        </>
      ) : (
        <>
          <p>
            Dashboard:{" "}
            {exam.dashboard_missing
              ? "Not submitted or incomplete"
              : "Submitted"}
            . MCQ score is available immediately.
          </p>
          <p>
            Practical marks have not been assessed. An overall /100 result and
            completion certificate require the recorded practical assessment.
          </p>
        </>
      )}
    </Card>
  );
}

export function CourseLeaderboard() {
  const context = useCourseAcademic();
  return (
    <Card className="course-panel">
      <h2>Course leaderboard</h2>
      <p>
        Final marks out of 100, shown only after verification and an active
        completion certificate has been issued.
      </p>
      {context?.status ? (
        context.status.leaderboard.length ? (
          <div className="course-leaderboard">
            <table aria-label="Power BI course leaderboard">
              <thead>
                <tr>
                  <th scope="col">Student name</th>
                  <th scope="col">Marks</th>
                </tr>
              </thead>
              <tbody>
                {context.status.leaderboard.map((entry, index) => (
                  <tr key={`${entry.name}:${index}`}>
                    <td>
                      <bdi>{entry.name}</bdi>
                    </td>
                    <td>{entry.marks}/100</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No verified completion certificates have been issued yet.</p>
        )
      ) : (
        <p>Leaderboard is currently unavailable. Please retry.</p>
      )}
      <Button
        variant="outline"
        onClick={() => {
          void context?.refresh();
        }}
      >
        Refresh results
      </Button>
      {context?.error && <p role="status">{context.error}</p>}
    </Card>
  );
}
