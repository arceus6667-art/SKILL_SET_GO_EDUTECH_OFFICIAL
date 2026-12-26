"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { courseFileType, validFileHeader } from "@/lib/course-files";

export function EvidenceUpload({
  slot,
  label,
}: {
  slot: string;
  label: string;
}) {
  const [busy, setBusy] = useState(false),
    [percent, setPercent] = useState<number | null>(null),
    [message, setMessage] = useState(""),
    [ok, setOk] = useState(false);
  const router = useRouter(),
    external = slot.startsWith("external_");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form),
      file = data.get("file");
    setOk(false);
    setMessage("");
    if (!(file instanceof File)) return;
    const mime = courseFileType(slot, file.name, file.size);
    if (
      !mime ||
      !validFileHeader(
        mime,
        new Uint8Array(await file.slice(0, 16).arrayBuffer()),
      )
    ) {
      setMessage(
        external
          ? "Choose a valid PDF, PNG or JPEG up to 10 MB."
          : "Choose a standard unencrypted .pbix up to 50 MB.",
      );
      return;
    }
    setBusy(true);
    setPercent(0);
    const json = async (body: object) => {
      const response = await fetch("/api/courses/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error ?? "Upload failed.");
      return result;
    };
    try {
      const findings = [
        String(data.get("finding_1") ?? "").trim(),
        String(data.get("finding_2") ?? "").trim(),
      ];
      const prepared = await json({
        action: "prepare",
        slot,
        file_name: file.name,
        byte_size: file.size,
        issuer_url: data.get("issuer_url"),
        certificate_id: data.get("certificate_id"),
        dax_query: data.get("dax_query"),
        validation_note: data.get("validation_note"),
        finding_1: findings[0],
        finding_2: findings[1],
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
          reject(Error("Storage upload failed. Check your connection."));
        xhr.ontimeout = () => reject(Error("Upload timed out. Please retry."));
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(
                Error("Private storage rejected this file. Please retry."),
              );
        const body = new FormData();
        body.append("cacheControl", "3600");
        body.append(
          "file",
          new File([file], file.name, { type: prepared.mime_type }),
        );
        xhr.send(body);
      });
      setPercent(100);
      setMessage("Upload complete. Verifying and saving your submission…");
      const finished = await json({
        action: "finish",
        ticket: prepared.ticket,
      });
      setOk(true);
      setMessage(
        finished.status === "approved"
          ? "Submitted and approved automatically under course policy. No manual academic or issuer verification was performed."
          : "Submitted. Manual review is enabled for this course.",
      );
      form.reset();
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "The upload could not finish. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="gateway-form course-upload"
      aria-busy={busy}
    >
      <label htmlFor={`upload-${slot}`}>{label}</label>
      <input
        id={`upload-${slot}`}
        name="file"
        type="file"
        required
        disabled={busy}
        accept={external ? ".pdf,.png,.jpg,.jpeg" : ".pbix"}
        aria-describedby={`hint-${slot}`}
      />
      <small id={`hint-${slot}`}>
        {external
          ? "PDF, PNG or JPEG up to 10 MB"
          : "A separate .pbix file up to 50 MB"}
        . Private storage. Acceptance follows the course approval setting.
      </small>
      {external && (
        <>
          <label htmlFor={`issuer-${slot}`}>
            Issuer verification URL (optional)
          </label>
          <input
            id={`issuer-${slot}`}
            name="issuer_url"
            type="url"
            maxLength={1500}
            placeholder="https://"
            disabled={busy}
          />
          <label htmlFor={`certificate-id-${slot}`}>
            Certificate ID (optional)
          </label>
          <input
            id={`certificate-id-${slot}`}
            name="certificate_id"
            maxLength={200}
            disabled={busy}
          />
        </>
      )}
      {slot === "practical_1" && (
        <>
          <label htmlFor="dax-query">Your EVALUATE DAX query</label>
          <textarea
            id="dax-query"
            name="dax_query"
            required
            minLength={8}
            maxLength={20000}
            rows={7}
            disabled={busy}
          />
          <label htmlFor="validation-note">
            How did you check the numbers?
          </label>
          <textarea
            id="validation-note"
            name="validation_note"
            required
            minLength={10}
            maxLength={4000}
            rows={3}
            disabled={busy}
          />
        </>
      )}
      {slot === "practical_3" &&
        [1, 2].map((n) => (
          <div className="course-field" key={n}>
            <label htmlFor={`finding-${n}`}>Finding {n}</label>
            <textarea
              id={`finding-${n}`}
              name={`finding_${n}`}
              required
              minLength={10}
              maxLength={3900}
              disabled={busy}
            />
          </div>
        ))}
      {percent !== null && (
        <div>
          <label htmlFor={`progress-${slot}`}>{percent}% uploaded</label>
          <progress
            id={`progress-${slot}`}
            aria-label={`${label} upload progress`}
            value={percent}
            max={100}
          />
        </div>
      )}
      <Button type="submit" variant="outline" disabled={busy}>
        {busy ? "Uploading and saving…" : "Submit for review"}
      </Button>
      <p role={ok ? "status" : "alert"}>{message}</p>
    </form>
  );
}
