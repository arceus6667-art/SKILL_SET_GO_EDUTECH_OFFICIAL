"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { updateAssignment } from "@/app/student/learning-actions";
import type { Attempt } from "@/lib/student/learning";

const messages: Record<string, string> = {
  invalid: "Check your submission details and try again.", invalid_file: "This file type, size, or file content is not allowed.",
  invalid_url: "Enter supported HTTPS links and keep your report and notes within the stated limits.",
  locked: "This attempt is locked or has already been submitted.", late: "This assignment has a strict deadline that has passed.",
  incomplete_upload: "Finish uploading every file, or remove the incomplete files before submitting.",
  empty: "Attach a file, provide a link, or enter a report before submitting.", file_limit: "Each attempt supports up to eight files.",
  interrupted: "The upload was interrupted. Select the same file to resume, or remove it.",
  unavailable: "This assignment is temporarily unavailable.", disabled: "Submissions are disabled for this assignment.",
};
const linkFields = { github: "GitHub repository URL", drive: "Google Drive URL", demo: "Project demonstration URL" } as const;
const fileTypes: Record<string, string> = { pdf: ".pdf", zip: ".zip", image: ".png,.jpg,.jpeg,.webp", source: ".txt,.py,.js,.jsx,.ts,.tsx,.html,.css,.java,.c,.cpp,.h,.hpp,.cs,.go,.rs,.sql,.json,.md,.ipynb,.csv,.yaml,.yml,.xml,.sh,.r" };

type EditorFile = { id: string; original_name: string; byte_size: number; ready?: boolean };
type UploadResult = { status: string; file?: string; attempt?: string };

function uploadFile(url: string, file: File, onProgress: (value: number) => void, resume?: string) {
  return new Promise<UploadResult>((resolve) => {
    const request = new XMLHttpRequest();
    const form = new FormData();
    form.set("file", file);
    if (resume) form.set("resume", resume);
    request.open("POST", url);
    request.timeout = 45000;
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.min(99, Math.round(event.loaded / event.total * 100))); };
    request.onload = () => {
      try { resolve(JSON.parse(request.responseText)); }
      catch { resolve({ status: request.status === 413 ? "invalid_file" : "interrupted" }); }
    };
    request.onerror = request.ontimeout = request.onabort = () => resolve({ status: "interrupted" });
    request.send(form);
  });
}

export function SubmissionEditor({ enrollment, assignment, methods, maxBytes, draft, latestStatus, canEdit, canWithdraw }: {
  enrollment: string; assignment: string; methods: string[]; maxBytes: number; draft?: Attempt; latestStatus?: string; canEdit: boolean; canWithdraw: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const queued = useRef<"submit" | "withdraw">("submit");
  const [dialogAction, setDialogAction] = useState<"submit" | "withdraw">("submit");
  const [attempt, setAttempt] = useState(draft?.id);
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const [report, setReport] = useState(draft?.written_report ?? "");
  const [links, setLinks] = useState(draft?.links ?? {});
  const [localFiles, setFiles] = useState<EditorFile[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [closedAttempt, setClosedAttempt] = useState<string>();
  const serverDraft = draft?.id === closedAttempt ? undefined : draft;
  const files = [...new Map([...(serverDraft?.files ?? []), ...localFiles].filter((file) => !removed.includes(file.id)).map((file) => [file.id, file])).values()];
  const [progress, setProgress] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const storageBusy = useRef(false);
  const url = "/student/uploads?" + new URLSearchParams({ enrollment, assignment });
  const fileMethods = methods.filter((method) => method in fileTypes);
  const blocked = pending || progress !== null;

  function show(status: string, success: string) {
    setFailed(status !== "ok");
    setAnnouncement(status === "ok" ? success : (messages[status] ?? "Your changes could not be saved. Please try again."));
  }

  async function addFiles(items: FileList | File[]) {
    if (blocked || storageBusy.current || !canEdit || !fileMethods.length) return;
    storageBusy.current = true;
    const candidates = Array.from(items);
    let updated = [...files];
    try {
      for (const file of candidates) {
        if (file.size < 1 || file.size > maxBytes) { show("invalid_file", ""); continue; }
        const matching = updated.find((entry) => !entry.ready && entry.original_name === file.name && entry.byte_size === file.size);
        setProgress(0);
        const result = await uploadFile(url, file, setProgress, matching?.id);
        if (result.attempt) setAttempt(result.attempt);
        if (result.file) {
          const row = { id: result.file, original_name: file.name, byte_size: file.size, ready: result.status === "ok" };
          updated = [...updated.filter((entry) => entry.id !== result.file), row];
          setFiles(updated);
        }
        show(result.status, file.name + " uploaded to your draft.");
        if (result.status === "interrupted" && !result.file) router.refresh();
      }
    } finally { storageBusy.current = false; setProgress(null); }
  }

  function onSelection(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) void addFiles(Array.from(event.target.files));
    event.target.value = "";
  }

  function remove(id: string) {
    start(async () => {
      try {
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "abandon", file: id }), signal: AbortSignal.timeout(15000) });
        if (!response.ok) { show("unavailable", ""); return; }
        setRemoved((previous) => [...previous, id]);
        setFiles((previous) => previous.filter((file) => file.id !== id));
        show("ok", "File removed from your draft.");
      } catch { show("unavailable", ""); }
    });
  }

  function commit(action: "draft" | "submit" | "withdraw") {
    dialog.current?.close();
    start(async () => {
      try {
        let current = attempt ?? serverDraft?.id;
        if (action === "submit" && !current) {
          const saved = await updateAssignment(enrollment, assignment, "draft", { notes, report, links });
          if (saved.status !== "ok" || !saved.attempt) { show(saved.status, ""); return; }
          current = saved.attempt;
          setAttempt(current);
        }
        const result = await updateAssignment(enrollment, assignment, action, { notes, report, links, attempt: current });
        if (result.attempt) setAttempt(result.attempt);
        show(result.status, action === "draft" ? "Draft saved." : action === "submit" ? "Assignment submitted successfully." : "Submission withdrawn.");
        if (result.status === "ok") {
          if (action !== "draft") { setClosedAttempt(current); setFiles([]); setRemoved([]); setAttempt(undefined); }
          if (action === "draft") void fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cleanup" }) }).catch(() => {});
          router.refresh();
        }
      } catch { show("unavailable", ""); }
    });
  }

  function confirm(action: "submit" | "withdraw") {
    queued.current = action;
    setDialogAction(action);
    dialog.current?.showModal();
  }

  return <section className="submission-editor" aria-label="Assignment submission">
    {(canEdit || canWithdraw) && <h3>Submission</h3>}
    {canEdit && <>
      {fileMethods.length > 0 && <div className="learning-upload" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void addFiles(event.dataTransfer.files); }}>
        <UploadCloud size={21} aria-hidden="true" /><div><strong>Drop files here</strong><p className="student-muted">Up to {(maxBytes / 1048576).toFixed(maxBytes % 1048576 ? 2 : 0)} MB per file. Select an incomplete file again to resume it.</p></div>
        <input type="file" ref={input} accept={fileMethods.map((method) => fileTypes[method]).join(",")} onChange={onSelection} hidden multiple />
        <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()} disabled={blocked}>Choose files</Button>
        {progress !== null && <div className="learning-upload-progress"><label htmlFor={"progress-" + assignment}>Uploading {progress}%</label><progress id={"progress-" + assignment} value={progress} max={100} /></div>}
      </div>}
      {files.length > 0 && <ul className="learning-draft-files">{files.map((file) => <li key={file.id}>
        <span>{file.original_name} <small>{file.ready ? "Uploaded" : "Upload incomplete"}</small></span>
        <Button type="button" size="icon" variant="ghost" aria-label={"Remove " + file.original_name} disabled={blocked} onClick={() => remove(file.id)}><X size={17} /></Button>
      </li>)}</ul>}
      {Object.entries(linkFields).filter(([key]) => methods.includes(key)).map(([key, label]) => <label key={key}>{label}<input type="url" maxLength={700} value={links[key] ?? ""} onChange={(event) => setLinks((current) => ({ ...current, [key]: event.target.value }))} /></label>)}
      {(methods.includes("report") || methods.includes("text")) && <label>Written report<textarea rows={5} maxLength={16000} value={report} onChange={(event) => setReport(event.target.value)} /></label>}
      <label>Submission notes<textarea rows={3} maxLength={4000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
      <div className="learning-editor-actions">
        <Button type="button" variant="outline" size="sm" onClick={() => commit("draft")} disabled={blocked}>Save Draft</Button>
        <Button type="button" size="sm" onClick={() => confirm("submit")} disabled={blocked || files.some((file) => !file.ready)}>{latestStatus === "revision_required" ? "Resubmit Assignment" : "Submit Assignment"}</Button>
      </div>
    </>}
    {canWithdraw && <Button type="button" size="sm" variant="outline" disabled={blocked} onClick={() => confirm("withdraw")}>Withdraw submission</Button>}
    {announcement && <p className={failed ? "learning-feedback-error" : "learning-feedback"} role={failed ? "alert" : "status"}>{announcement}</p>}
    <dialog className="learning-dialog card" ref={dialog}>
      <h3>{dialogAction === "submit" ? "Submit this attempt?" : "Withdraw this attempt?"}</h3>
      <p>{dialogAction === "submit" ? "This attempt will be locked for review." : "The attempt will remain in your submission history."}</p>
      <div className="learning-editor-actions"><Button type="button" variant="outline" size="sm" onClick={() => dialog.current?.close()}>Cancel</Button>
        <Button type="button" size="sm" disabled={blocked} onClick={() => commit(queued.current)}>{dialogAction === "submit" ? "Confirm submission" : "Confirm withdrawal"}</Button></div>
    </dialog>
  </section>;
}
