"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  examBrief,
  examWindowOpen,
  indiaTime,
  remainingSeconds,
  type ExamState,
} from "@/lib/exam-model";
import { validFileHeader } from "@/lib/course-files";
import type { Evidence } from "@/lib/course-model";
type Draft =
  | { action: "answer"; position: number; answer: number; revision: number }
  | { action: "observation"; observation: string; revision: number };
async function request(body: object) {
  const response = await fetch("/api/courses/exam", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? "Assessment unavailable.");
  return data;
}

export function CourseExam({
  initial,
  approvals,
}: {
  initial: ExamState;
  approvals: Evidence[];
}) {
  const [state, setState] = useState(initial),
    [question, setQuestion] = useState(1),
    [drafts, setDrafts] = useState<Record<string, Draft>>({}),
    [notice, setNotice] = useState(""),
    [saveState, setSaveState] = useState("All changes saved"),
    [busy, setBusy] = useState(false),
    [tick, setTick] = useState(0),
    [clock, setClock] = useState({
      server: Date.parse(initial.server_now),
      received: 0,
    });
  const queue = useRef<Record<string, Draft>>({}),
    flushing = useRef<Promise<void> | null>(null),
    stateRef = useRef(initial),
    expiry = useRef(false);
  const attempt = state.attempt,
    key = attempt ? `ssg-exam-drafts:${state.enrollment_id}:${attempt.id}` : "",
    keyRef = useRef(key);
  const store = useCallback(() => {
    setDrafts({ ...queue.current });
    try {
      if (keyRef.current)
        sessionStorage.setItem(keyRef.current, JSON.stringify(queue.current));
    } catch {
      setNotice(
        "Browser draft storage is unavailable. Stay connected until each answer is saved.",
      );
    }
  }, []);
  const refresh = useCallback(async () => {
    const fresh = (await request({ action: "state" })) as ExamState;
    stateRef.current = fresh;
    setClock({
      server: Date.parse(fresh.server_now),
      received: performance.now(),
    });
    setState(fresh);
    return fresh;
  }, []);
  useEffect(() => {
    // The Tasks panel may first open well after the portal was loaded.
    // Reconcile the attempt and server clock immediately without blocking tabs.
    void Promise.resolve()
      .then(refresh)
      .catch(() => setSaveState("Reconnecting to assessment…"));
  }, [refresh]);
  const flush = useCallback(async () => {
    if (flushing.current) return flushing.current;
    flushing.current = (async () => {
      while (Object.keys(queue.current).length) {
        const entry = Object.entries(queue.current)[0],
          draftKey = entry[0],
          draft = entry[1],
          current = stateRef.current.attempt;
        if (!current || current.status !== "in_progress") return;
        try {
          setSaveState("Saving…");
          const result = await request({ ...draft, attempt_id: current.id });
          if (result.closed) {
            queue.current = {};
            store();
            await refresh();
            setSaveState("Time ended. Only server-saved work was submitted.");
            return;
          }
          if (result.conflict) {
            delete queue.current[draftKey];
            setNotice(
              "This item changed in another tab. The saved version has been restored; review it before editing again.",
            );
            await refresh();
          } else if (queue.current[draftKey] === draft)
            delete queue.current[draftKey];
          else if (queue.current[draftKey])
            queue.current[draftKey].revision = result.revision;
          if (!result.conflict) {
            const previous = stateRef.current.attempt!;
            const updated =
              draft.action === "answer"
                ? {
                    ...previous,
                    answers: [
                      ...previous.answers.filter(
                        (x) => x.position !== draft.position,
                      ),
                      {
                        position: draft.position,
                        answer: draft.answer,
                        revision: result.revision,
                      },
                    ],
                  }
                : {
                    ...previous,
                    observation: draft.observation,
                    observation_revision: result.revision,
                  };
            stateRef.current = { ...stateRef.current, attempt: updated };
            setState(stateRef.current);
          }
          store();
          setSaveState(
            Object.keys(queue.current).length ? "Saving…" : "All changes saved",
          );
        } catch (error) {
          setSaveState("Not yet saved — reconnect to retry");
          setNotice(error instanceof Error ? error.message : "Save failed.");
          return;
        }
      }
    })().finally(() => {
      flushing.current = null;
    });
    return flushing.current;
  }, [refresh, store]);
  useEffect(() => {
    Promise.resolve().then(() =>
      setClock({
        server: Date.parse(initial.server_now),
        received: performance.now(),
      }),
    );
    const interval = setInterval(() => setTick(performance.now()), 1000);
    return () => clearInterval(interval);
  }, [initial.server_now]);
  useEffect(() => {
    keyRef.current = key;
    Promise.resolve().then(() => {
      if (!key || stateRef.current.attempt?.status !== "in_progress") return;
      try {
        const restored = JSON.parse(sessionStorage.getItem(key) ?? "{}");
        if (restored && typeof restored === "object") queue.current = restored;
        store();
        void flush();
      } catch {
        setNotice(
          "Local draft recovery failed. Server-saved answers are intact.",
        );
      }
    });
  }, [key, flush, store]);
  useEffect(() => {
    const retry = () => {
      void flush();
      void refresh().catch(() =>
        setSaveState("Offline — saved clock continues"),
      );
    };
    const interval = setInterval(retry, 20000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", retry);
    };
  }, [flush, refresh]);
  const remaining = attempt
    ? remainingSeconds(
        attempt.deadline,
        clock.server,
        Math.max(0, tick - clock.received),
      )
    : 7200;
  useEffect(() => {
    if (
      attempt?.status === "in_progress" &&
      remaining === 0 &&
      !expiry.current
    ) {
      expiry.current = true;
      void refresh().catch(() =>
        setNotice(
          "Time has ended. The server will finalize your saved work. Reconnect to see the status.",
        ),
      );
    }
  }, [remaining, attempt?.status, refresh]);
  function edit(draft: Draft) {
    const draftKey =
      draft.action === "answer" ? String(draft.position) : "observation";
    queue.current[draftKey] = draft;
    store();
    setSaveState("Changes pending");
    void flush();
  }
  async function start() {
    setBusy(true);
    setNotice("");
    try {
      const fresh = (await request({ action: "start" })) as ExamState;
      stateRef.current = fresh;
      setClock({
        server: Date.parse(fresh.server_now),
        received: performance.now(),
      });
      expiry.current = false;
      setState(fresh);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to start.");
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    const answered = Object.keys(answerMap).length;
    if (
      !window.confirm(
        `Submit this assessment now? ${answered} of 30 questions are answered. ${attempt?.operation_uploaded ? "An uploaded dashboard is recorded." : "No completed dashboard upload is recorded; it will be flagged incomplete."} You cannot edit after submission.`,
      )
    )
      return;
    setBusy(true);
    await flush();
    if (Object.keys(queue.current).length) {
      setNotice(
        "Some work has not reached the server. Reconnect and save before submitting.",
      );
      setBusy(false);
      return;
    }
    try {
      await request({ action: "submit", attempt_id: attempt?.id });
      await refresh();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Submission could not be confirmed. Refresh to check the saved status.",
      );
    } finally {
      setBusy(false);
    }
  }
  const answerMap: Record<number, number> = Object.fromEntries(
    attempt?.answers.map((a) => [a.position, a.answer]) ?? [],
  );
  for (const draft of Object.values(drafts))
    if (draft.action === "answer") answerMap[draft.position] = draft.answer;
  const open = examWindowOpen(
    state.schedules,
    clock.server + Math.max(0, tick - clock.received),
  );
  const bankReady = state.readiness?.question_bank_ready ?? true;
  if (!attempt || attempt.status !== "in_progress")
    return (
      <Card className="course-panel">
        <h2>
          {attempt?.status === "under_review"
            ? "Assessment submitted"
            : attempt?.status === "finalized"
              ? "Your assessment result"
              : "Final Examination"}
        </h2>
        <p>
          120 minutes from your server-recorded start. 30 single-answer
          questions worth 60 marks, plus one dashboard operation worth 40 marks.
          Pass at 70/100 after the operation is graded.
        </p>
        {attempt && (
          <p>
            Attempt {attempt.attempt_no} ·{" "}
            {attempt.timed_out
              ? "Time expired; saved work submitted"
              : "Submitted work is locked"}
            {attempt.operation_incomplete
              ? " · Dashboard operation incomplete"
              : attempt.operation_uploaded
                ? " · Dashboard upload recorded"
                : " · Dashboard reviewed outside portal"}
          </p>
        )}
        {attempt?.status === "under_review" && (
          <section aria-label="Automatic exam summary">
            <h3>MCQ score: {attempt.mcq_marks ?? "Unavailable"}/60</h3>
            <p>
              Dashboard:{" "}
              {attempt.dashboard_status === "submitted"
                ? "Submitted"
                : "Not submitted"}
              .
            </p>
            <p>
              The practical score has not been assessed. No overall /100 score
              or pass result is claimed without that assessment.
            </p>
          </section>
        )}
        {state.result && (
          <>
            <h3>
              {state.result.passed ? "Passed" : "Not passed"} ·{" "}
              {state.result.total_marks}/100
            </h3>
            <p>
              Questions: {state.result.mcq_marks}/60 · Dashboard:{" "}
              {state.result.operation_marks}/40
            </p>
            <p>
              Rubric: model {state.result.rubric.model}/10, attendance metric{" "}
              {state.result.rubric.metric}/10, visuals and slicer{" "}
              {state.result.rubric.visuals}/15, interpretation{" "}
              {state.result.rubric.interpretation}/5.
            </p>
            <p>{state.result.feedback}</p>
            <p>Published {indiaTime(state.result.graded_at)}</p>
            {state.result.passed && state.ready && (
              <Link
                className="course-file-link"
                href="/courses/power-bi-applied-analytics/certificate"
              >
                Download your Certificate of Completion
              </Link>
            )}
          </>
        )}
        <h3>Readiness checklist</h3>
        <ul className="course-brief-list">
          {[
            "external_1",
            "external_2",
            "practical_1",
            "practical_2",
            "practical_3",
          ].map((slot) => (
            <li key={slot}>
              {(
                state.readiness
                  ? state.readiness.approved_slots.includes(slot)
                  : approvals.some(
                      (e) => e.slot === slot && e.status === "approved",
                    )
              )
                ? "✓ Approved"
                : "○ Approval required"}
              : {slot.replaceAll("_", " ")}
            </li>
          ))}
          <li>
            {(state.readiness?.dataset_available ?? state.ready)
              ? "✓ Approved classroom dataset available"
              : "○ Staff must publish the classroom workbook before the exam can start"}
          </li>
          {!bankReady && (
            <li>○ Staff must publish all 30 assessment questions</li>
          )}
        </ul>
        <h3>Assessment schedule (Asia/Kolkata)</h3>
        {state.schedules.length ? (
          state.schedules.map((s) => (
            <div key={s.id}>
              <strong>{s.title}</strong>
              <p>
                {s.last_start_at === "infinity"
                  ? `Available from ${indiaTime(s.opens_at)}. Start when your five coursework approvals are complete; you receive 120 minutes.`
                  : `Opens ${indiaTime(s.opens_at)}. Last allowed start ${indiaTime(s.last_start_at)}.`}
              </p>
            </div>
          ))
        ) : (
          <p>
            No published assessment window is available. Staff will publish the
            opening and last-start times.
          </p>
        )}
        {(!attempt || state.retake_authorized) && (
          <Button
            onClick={start}
            disabled={busy || !state.ready || !open || !bankReady}
            variant="accent"
          >
            {busy
              ? "Starting…"
              : attempt
                ? "Start authorized retake"
                : "Start Exam"}
          </Button>
        )}
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            void refresh()
              .then(() => setNotice("Exam availability updated."))
              .catch(() => setNotice("Could not refresh. Please try again."));
          }}
        >
          Refresh exam availability
        </Button>
        {attempt && !state.retake_authorized && (
          <p>
            Reopening for grading or a new attempt requires a recorded staff
            decision. Refreshing or opening a second tab does not create another
            attempt.
          </p>
        )}
        <p role="alert">{notice}</p>
      </Card>
    );
  const current =
      attempt.questions.find((q) => q.position === question) ??
      attempt.questions[0],
    observationDraft = drafts.observation;
  return (
    <div className="exam-workspace">
      <Card className="course-panel exam-summary">
        <div className="exam-summary-row">
          <h2>Final Examination · Attempt {attempt.attempt_no}</h2>
          <strong role="timer" aria-live="off" aria-label="Time remaining">
            {String(Math.floor(remaining / 3600)).padStart(2, "0")}:
            {String(Math.floor((remaining % 3600) / 60)).padStart(2, "0")}:
            {String(remaining % 60).padStart(2, "0")}
          </strong>
        </div>
        <p>
          Deadline: {indiaTime(attempt.deadline)} ·{" "}
          {Object.keys(answerMap).length} of 30 answered
        </p>
        <p role="status">{saveState}</p>
        {remaining <= 300 && (
          <p role="status">
            {remaining <= 60
              ? "Less than one minute remains. Only work saved before the deadline counts."
              : "Five minutes or less remain. Finish your dashboard upload and save your observation."}
          </p>
        )}
        <p role="alert">{notice}</p>
      </Card>
      <Card className="course-panel">
        <nav className="exam-navigator" aria-label="Question navigator">
          {attempt.questions.map((q) => (
            <button
              key={q.position}
              type="button"
              aria-current={question === q.position ? "step" : undefined}
              aria-label={`Question ${q.position}${answerMap[q.position] !== undefined ? ", answered" : ", unanswered"}`}
              data-answered={answerMap[q.position] !== undefined}
              onClick={() => setQuestion(q.position)}
            >
              {q.position}
            </button>
          ))}
        </nav>
        <fieldset disabled={remaining === 0 || busy}>
          <legend>
            Question {current.position}. {current.prompt}
          </legend>
          {current.choices.map((choice, index) => (
            <label className="exam-choice" key={index}>
              <input
                type="radio"
                name={`question-${current.position}`}
                value={index}
                checked={answerMap[current.position] === index}
                onChange={() =>
                  edit({
                    action: "answer",
                    position: current.position,
                    answer: index,
                    revision:
                      attempt.answers.find(
                        (a) => a.position === current.position,
                      )?.revision ?? 0,
                  })
                }
              />
              {choice}
            </label>
          ))}
        </fieldset>
        <div className="exam-summary-row">
          <Button
            variant="outline"
            onClick={() => setQuestion(Math.max(1, question - 1))}
            disabled={question === 1}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            onClick={() => setQuestion(Math.min(30, question + 1))}
            disabled={question === 30}
          >
            Next
          </Button>
        </div>
      </Card>
      <Card className="course-panel">
        <h2>Employee Attendance Dashboard</h2>
        <p>{examBrief}</p>
        <Link className="course-file-link" href="/courses/dataset">
          Download approved classroom workbook
        </Link>
        <label htmlFor="exam-observation">Your written observation</label>
        <textarea
          id="exam-observation"
          className="exam-observation"
          value={
            observationDraft?.action === "observation"
              ? observationDraft.observation
              : attempt.observation
          }
          maxLength={4000}
          disabled={remaining === 0 || busy}
          onChange={(e) =>
            edit({
              action: "observation",
              observation: e.target.value,
              revision: attempt.observation_revision,
            })
          }
        />
        <p>
          Dashboard:{" "}
          {attempt.operation_uploaded
            ? `${attempt.operation_file_name} (${attempt.operation_verified ? "verified" : "awaiting file verification"})`
            : "No completed upload recorded"}
        </p>
        <ExamOperationUpload
          attemptId={attempt.id}
          disabled={remaining === 0 || busy}
          onSaved={refresh}
        />
        <p>
          A missing dashboard or observation is flagged incomplete for staff
          review. Uploads must finish before your deadline; a transfer still in
          progress when time expires does not count.
        </p>
      </Card>
      <Button
        variant="accent"
        disabled={busy || remaining === 0}
        onClick={submit}
      >
        {busy ? "Submitting…" : "Submit assessment"}
      </Button>
    </div>
  );
}

function ExamOperationUpload({
  attemptId,
  disabled,
  onSaved,
}: {
  attemptId: string;
  disabled: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false),
    [percent, setPercent] = useState<number | null>(null),
    [message, setMessage] = useState("");
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get("file");
    if (
      !(file instanceof File) ||
      !file.name.toLowerCase().endsWith(".pbix") ||
      file.size > 50 * 1024 * 1024 ||
      !validFileHeader(
        "application/octet-stream",
        new Uint8Array(await file.slice(0, 8).arrayBuffer()),
      )
    ) {
      setMessage("Choose a standard .pbix file up to 50 MB.");
      return;
    }
    setBusy(true);
    setPercent(0);
    try {
      const prepared = await request({
        action: "prepare_upload",
        attempt_id: attemptId,
        file_name: file.name,
        byte_size: file.size,
      });
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", prepared.url);
        xhr.setRequestHeader("x-upsert", "false");
        xhr.timeout = 180000;
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable)
            setPercent(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onerror = () =>
          reject(
            Error("Upload failed. Reconnect and retry before the deadline."),
          );
        xhr.ontimeout = () => reject(Error("Upload timed out."));
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(Error("Private storage rejected this upload."));
        const form = new FormData();
        form.append("cacheControl", "3600");
        form.append(
          "file",
          new File([file], file.name, { type: "application/octet-stream" }),
        );
        xhr.send(form);
      });
      await request({
        action: "finish_upload",
        attempt_id: attemptId,
        ticket: prepared.ticket,
      });
      setMessage("Dashboard uploaded and verified for this attempt.");
      await onSaved();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Upload could not finish.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={upload} className="gateway-form course-upload">
      <label htmlFor="exam-pbix">
        Exam dashboard .pbix (separate from coursework)
      </label>
      <input
        id="exam-pbix"
        name="file"
        type="file"
        accept=".pbix"
        required
        disabled={disabled || busy}
      />
      {percent !== null && (
        <div>
          <label htmlFor="exam-upload-progress">{percent}% uploaded</label>
          <progress
            id="exam-upload-progress"
            aria-label="Exam dashboard upload progress"
            value={percent}
            max={100}
          />
        </div>
      )}
      <Button type="submit" variant="outline" disabled={disabled || busy}>
        {busy ? "Uploading…" : "Upload exam dashboard"}
      </Button>
      <p role="status">{message}</p>
    </form>
  );
}
