"use client";
import { useActionState, useState } from "react";
import {
  examStaffAction,
  type ExamActionState,
} from "@/app/admin/courses/exam/actions";
import { Button } from "@/components/ui/button";
import { indiaInput, type ExamSchedule } from "@/lib/exam-model";
const initial: ExamActionState = { message: "" };
function Feedback({ state }: { state: ExamActionState }) {
  return <p role={state.ok ? "status" : "alert"}>{state.message}</p>;
}
export function ScheduleForm({ schedule }: { schedule?: ExamSchedule }) {
  const [noClosingDate, setNoClosingDate] = useState(schedule?.last_start_at === "infinity");
  const [state, action, pending] = useActionState(
    examStaffAction.bind(null, "schedule"),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-form">
      <input type="hidden" name="id" value={schedule?.id ?? ""} />
      <label>
        Assessment title
        <input
          name="title"
          defaultValue={schedule?.title ?? "Power BI Final Examination"}
          required
          minLength={3}
          maxLength={160}
        />
      </label>
      <label>
        Opening time (Asia/Kolkata)
        <input
          name="opens_at"
          type="datetime-local"
          defaultValue={schedule ? indiaInput(schedule.opens_at) : undefined}
          required
        />
      </label>
      <label className="course-check">
        <input type="checkbox" name="no_closing_date" checked={noClosingDate}
          onChange={(e) => setNoClosingDate(e.target.checked)} />
        Keep open for approved learners until staff unpublish this window
      </label>
      <label>
        Last allowed start (Asia/Kolkata)
        <input
          name="last_start_at"
          type="datetime-local"
          defaultValue={
            schedule && schedule.last_start_at !== "infinity" ? indiaInput(schedule.last_start_at) : undefined
          }
          required={!noClosingDate}
          disabled={noClosingDate}
        />
      </label>
      <label className="course-check">
        <input
          type="checkbox"
          name="published"
          defaultChecked={schedule?.published ?? false}
        />
        Publish this assessment window
      </label>
      <p>
        Every learner who starts within the window gets 120 minutes. Changing or
        unpublishing the window does not alter running deadlines.
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save schedule"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}
export function ExamGradeForm({
  id,
  incomplete,
  mcqMarks = 0,
  correction = false,
  gradedAt,
}: {
  id: string;
  incomplete: boolean;
  mcqMarks?: number;
  correction?: boolean;
  gradedAt?: string;
}) {
  const [external, setExternal] = useState(false), [zeroIncomplete, setZeroIncomplete] = useState(false);
  const [marks, setMarks] = useState<Record<string,string>>({model:"",metric:"",visuals:"",interpretation:""});
  const [notes, setNotes] = useState(""), [interpretation, setInterpretation] = useState(""), [feedback, setFeedback] = useState(""), [reason, setReason] = useState("");
  const nonzero = Object.values(marks).some(value => Number(value) !== 0);
  const allMarks = Object.values(marks).every(value => value !== "");
  const practical = zeroIncomplete ? 0 : Object.values(marks).reduce((sum,value) => sum+Number(value),0);
  const [state, action, pending] = useActionState(
    examStaffAction.bind(null, "grade"),
    initial,
  );
  return (
    <form action={action} onReset={event => event.preventDefault()} className="gateway-form course-form">
      <input type="hidden" name="attempt_id" value={id} />
      {correction && <><input type="hidden" name="correction" value="on" />
        <input type="hidden" name="expected_graded_at" value={gradedAt ?? ""} />
        <h3>Correct and republish this result</h3>
        <p>This keeps the saved MCQ score and original exam attempt. Enter the actual assessed practical marks; publishing replaces the previous result with an audit record.</p>
        <label>Reason for correcting the published result<textarea name="correction_reason" required minLength={10} maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)} /></label>
      </>}
      <p>
        Open the .pbix and assess: Employees/Departments/Attendance model;
        weighted SUM(DaysPresent)/SUM(WorkingDays); month trend, department
        comparison and slicer; written observation.
      </p>
      {incomplete && <p role="note">The portal dashboard or written observation is missing. Record an external review if you assessed the work elsewhere, or explicitly publish incomplete work at 0/40. Entering marks alone does not publish a result.</p>}
      <label className="course-check">
        <input type="checkbox" name="external_review" checked={external}
          onChange={(e) => { setExternal(e.target.checked); if (e.target.checked) setZeroIncomplete(false); }} />
        I reviewed this learner’s dashboard outside the portal
      </label>
      {external && <>
        <label>Review source and dashboard checks
          <textarea name="external_review_notes" required minLength={20} maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)}
            placeholder="Where you received the dashboard and how you checked the model, metric, visuals and slicer." />
        </label>
        <label>Learner’s interpretation reviewed by staff
          <textarea name="external_interpretation" required minLength={10} maxLength={4000} value={interpretation} onChange={e=>setInterpretation(e.target.value)}
            placeholder="Record the learner’s observation or interpretation you assessed." />
        </label>
        <p>This records a staff review, not an in-exam upload. The saved MCQ answers, score and deadline stay unchanged.</p>
      </>}
      {[
        { key: "model", label: "Model and relationships", max: 10 },
        { key: "metric", label: "Weighted attendance metric", max: 10 },
        { key: "visuals", label: "Visuals and slicer", max: 15 },
        { key: "interpretation", label: "Interpretation", max: 5 },
      ].map((item) => (
        <label key={item.key}>
          {item.label} (0–{item.max})
          <input
            name={item.key}
            type="number"
            min={0}
            max={item.max}
            step={1}
            value={zeroIncomplete ? "0" : marks[item.key]}
            readOnly={zeroIncomplete}
            onChange={e => setMarks(old=>({...old,[item.key]:e.target.value}))}
            required
          />
        </label>
      ))}
      <label>
        Student feedback
        <textarea name="feedback" maxLength={4000} required={zeroIncomplete} minLength={zeroIncomplete ? 10 : undefined} value={feedback} onChange={e=>setFeedback(e.target.value)} />
      </label>
      <label className="course-check">
        <input
          type="checkbox"
          name="finalize_incomplete"
          checked={zeroIncomplete}
          disabled={nonzero}
          onChange={(e) => { setZeroIncomplete(e.target.checked); if (e.target.checked) setExternal(false); }}
        />
        Finalize missing/invalid dashboard or observation as incomplete (0/40;
        written feedback required)
      </label>
      {nonzero && <p>Practical marks are entered. The 0/40 incomplete option is disabled so these marks cannot be overwritten.</p>}
      <p role="status">{allMarks || zeroIncomplete ? `Publication preview: ${mcqMarks}/60 + ${practical}/40 = ${mcqMarks+practical}/100. ${zeroIncomplete ? "Incomplete work: certificate will not be issued." : mcqMarks+practical>=70 ? "Passing total; all academic requirements must remain approved for a certificate." : "Below the 70/100 passing score."}` : "Enter all four practical rubric marks to preview the final result."}</p>
      <p>
        Publish records the total and outcome on the server. A complete, passing
        assessment automatically issues the course credential when all
        requirements remain approved.
      </p>
      <Button type="submit" disabled={pending || (!allMarks && !zeroIncomplete) || (incomplete && !external && !zeroIncomplete)}>
        {pending ? "Publishing…" : correction ? "Correct and republish result" : "Grade and publish result"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}
export function ExamReasonForm({
  mode,
  attemptId,
  enrollmentId,
}: {
  mode: "retake" | "reopen_result" | "restore_credential";
  attemptId: string;
  enrollmentId: string;
}) {
  const [state, action, pending] = useActionState(
    examStaffAction.bind(null, mode),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-form">
      <input name="attempt_id" type="hidden" value={attemptId} />
      <input name="enrollment_id" type="hidden" value={enrollmentId} />
      <label>
        Recorded reason
        <textarea name="reason" minLength={10} maxLength={2000} required />
      </label>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending
          ? "Saving…"
          : mode === "retake"
            ? "Authorize a new 120-minute retake"
            : mode === "reopen_result"
              ? "Reopen result for grading"
              : "Restore eligible credential"}
      </Button>
      <Feedback state={state} />
    </form>
  );
}
export type BankQuestion = {
  id: string;
  code: string;
  topic: string;
  prompt: string;
  choices: string[];
  correct_answer: number;
  active: boolean;
};
export function QuestionForm({ question }: { question: BankQuestion }) {
  const [state, action, pending] = useActionState(
    examStaffAction.bind(null, "question"),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-form">
      <input type="hidden" name="id" value={question.id} />
      <label>
        Question
        <textarea
          name="prompt"
          defaultValue={question.prompt}
          minLength={10}
          maxLength={2000}
          required
        />
      </label>
      {question.choices.map((choice, n) => (
        <label key={n}>
          Choice {n + 1}
          <input
            name={`choice_${n}`}
            defaultValue={choice}
            maxLength={1000}
            required
          />
        </label>
      ))}
      <label>
        Correct choice (staff only)
        <select name="correct_answer" defaultValue={question.correct_answer}>
          {question.choices.map((_, n) => (
            <option key={n} value={n}>
              Choice {n + 1}
            </option>
          ))}
        </select>
      </label>
      <label className="course-check">
        <input type="checkbox" name="active" defaultChecked={question.active} />
        Available for new attempts
      </label>
      <Button type="submit" disabled={pending}>
        Save bank question
      </Button>
      <Feedback state={state} />
    </form>
  );
}
export function BankImportForm() {
  const [state, action, pending] = useActionState(
    examStaffAction.bind(null, "import_bank"),
    initial,
  );
  return (
    <form action={action} className="gateway-form course-form">
      <label>
        Private 30-question seed bank
        <input
          name="bank"
          type="file"
          accept="application/json,.json"
          required
        />
      </label>
      <p>
        Required topic counts: Power Query 6, modeling 6, DAX 8, visual design
        6, interpretation 4. Keys stay in private database tables and are never
        returned by the learner API.
      </p>
      <Button type="submit" disabled={pending}>
        Import private question bank
      </Button>
      <Feedback state={state} />
    </form>
  );
}
