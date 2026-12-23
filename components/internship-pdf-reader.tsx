"use client";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from "pdfjs-dist";
function PdfPage({
  pdf,
  page,
  zoom,
}: {
  pdf: PDFDocumentProxy;
  page: number;
  zoom: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState(""),
    [links, setLinks] = useState<{ url: string; label: string }[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    let render:
      | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
      | undefined;
    void (async () => {
      try {
        const source = await pdf.getPage(page);
        if (cancelled || !canvas.current) return;
        const viewport = source.getViewport({ scale: zoom });
        const target = canvas.current;
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        target.width = Math.ceil(viewport.width * pixelRatio);
        target.height = Math.ceil(viewport.height * pixelRatio);
        target.style.width = "100%";
        target.style.height = "auto";
        render = source.render({
          canvas: target,
          viewport,
          transform:
            pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0],
        });
        await render.promise;
        const content = await source.getTextContent();
        const annotations = await source.getAnnotations();
        if (!cancelled) {
          setText(
            content.items
              .map((item) => ("str" in item ? item.str : ""))
              .join(" "),
          );
          setLinks(
            annotations
              .filter(
                (item) =>
                  typeof item.url === "string" && /^https?:\/\//.test(item.url),
              )
              .map((item) => ({
                url: item.url,
                label: item.title || item.url,
              })),
          );
        }
      } catch (cause) {
        if (!cancelled)
          setError(
            cause instanceof Error &&
              cause.name === "RenderingCancelledException"
              ? ""
              : "Page could not load. Reload the PDF or use Download PDF.",
          );
      }
    })();
    return () => {
      cancelled = true;
      render?.cancel();
    };
  }, [pdf, page, zoom]);
  return (
    <section
      aria-label={"PDF page " + page}
      style={{
        width: Math.round(zoom * 680),
        maxWidth: zoom <= 1 ? "100%" : undefined,
        margin: "0 auto",
      }}
    >
      {error && <p role="alert">{error}</p>}
      <canvas ref={canvas} aria-label={"Rendered PDF page " + page} />
      <details>
        <summary>Read page text</summary>
        <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {text || "Loading page text..."}
        </p>
      </details>
      {links.length > 0 && (
        <section aria-label="Links on this PDF page">
          <h2>Page links</h2>
          <ul>
            {links.map((link, i) => (
              <li key={i}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ overflowWrap: "anywhere" }}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
export function InternshipPdfReader({
  title,
  url,
}: {
  title: string;
  url: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [revision, setRevision] = useState(0),
    [message, setMessage] = useState(""),
    [pdf, setPdf] = useState<PDFDocumentProxy | null>(null),
    [page, setPage] = useState(1),
    [zoom, setZoom] = useState(1);
  useEffect(() => {
    let closed = false;
    let task: PDFDocumentLoadingTask | undefined;
    void (async () => {
      try {
        const engine = await import("pdfjs-dist");
        if (closed) return;
        engine.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        task = engine.getDocument({
          url: url + "&mode=read&reload=" + revision,
          withCredentials: true,
          useWasm: false,
        });
        const document = await task.promise;
        if (!closed) setPdf(document);
      } catch {
        if (!closed)
          setMessage(
            "The PDF could not load. Reload it, or use Open PDF / Download PDF.",
          );
      }
    })();
    return () => {
      closed = true;
      void task?.destroy();
    };
  }, [url, revision]);
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await container.current?.requestFullscreen();
    } catch {
      setMessage(
        "Full screen is unavailable in this browser. You can still read or download the PDF.",
      );
    }
  }
  return (
    <div
      ref={container}
      style={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        background: "var(--background)",
        color: "var(--foreground)",
      }}
    >
      <header
        style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center",
          padding: 12,
          borderBottom: "1px solid var(--border)",
        }}
      >
        <strong style={{ flexBasis: "100%" }}>{title}</strong>
        <button
          className="button button-outline"
          onClick={() => void fullscreen()}
        >
          Full screen
        </button>
        <button
          className="button button-outline"
          onClick={() => {
            setPdf(null);
            setMessage("");
            setRevision((n) => n + 1);
          }}
        >
          Reload PDF
        </button>
        <a
          className="button button-outline"
          href={url + "&mode=read"}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open PDF
        </a>
        <a className="button button-outline" href={url}>
          Download PDF
        </a>
        <button
          className="button button-outline"
          disabled={!pdf || page <= 1}
          onClick={() => setPage((n) => n - 1)}
        >
          Previous page
        </button>
        <span aria-live="polite">
          Page {page} of {pdf?.numPages ?? "..."}
        </span>
        <button
          className="button button-outline"
          disabled={!pdf || page >= pdf.numPages}
          onClick={() => setPage((n) => n + 1)}
        >
          Next page
        </button>
        <label>
          Zoom{" "}
          <select
            aria-label="PDF zoom"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          >
            <option value={1}>Fit width</option>
            <option value={1.5}>150%</option>
            <option value={2}>200%</option>
          </select>
        </label>
      </header>
      {message && <p role="status">{message}</p>}
      <div style={{ overflow: "auto", flex: 1, padding: 12 }}>
        {pdf ? (
          <PdfPage
            key={revision + "-" + page + "-" + zoom}
            pdf={pdf}
            page={page}
            zoom={zoom}
          />
        ) : (
          !message && <p role="status">Loading PDF...</p>
        )}
      </div>
    </div>
  );
}
