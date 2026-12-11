"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { storeOffers, type StorePurchase } from "@/lib/store-model";
async function call(data: object) {
  const r = await fetch("/api/courses/store/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
    body = await r.json();
  if (!r.ok) throw Error(body.error);
  return body;
}
export function StoreStaff({
  purchases,
  isAdmin,
  opensAt,
}: {
  purchases: StorePurchase[];
  isAdmin: boolean;
  opensAt: string;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState(""),
    [status, setStatus] = useState("all"),
    [offer, setOffer] = useState("all"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await action();
      router.refresh();
      setMessage("Saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="course-store">
      {isAdmin && (
        <Card className="course-panel">
          <h2>Internship offer opening</h2>
          <form
            className="course-form"
            action={(form) =>
              run(async () => {
                await call({
                  action: "configure",
                  opens_at: form.get("opens_at"),
                });
              })
            }
          >
            <label>
              Opening date and time (Asia/Kolkata)
              <input
                type="datetime-local"
                name="opens_at"
                defaultValue={opensAt}
                required
              />
            </label>
            <Button disabled={busy}>Save opening time</Button>
          </form>
        </Card>
      )}
      <Card className="course-panel">
        <h2>Optional services</h2>
        <p>
          Payment and service delivery are separate. Sandbox purchases are
          labelled and never create live internship access.
        </p>
        <div className="store-grid">
          <label>
            Learner name or email
            <input value={filter} onChange={(e) => setFilter(e.target.value)} />
          </label>
          <label>
            Offer
            <select value={offer} onChange={(e) => setOffer(e.target.value)}>
              <option value="all">All offers</option>
              {storeOffers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Delivery status
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All</option>
              <option value="requested">Requested</option>
              <option value="in_progress">In progress</option>
              <option value="ready">Ready</option>
            </select>
          </label>
        </div>
      </Card>
      <p role="status">{message}</p>
      {purchases
        .filter(
          (p) =>
            (p.official_name + " " + p.email)
              .toLowerCase()
              .includes(filter.toLowerCase()) &&
            (offer === "all" || p.offer === offer) &&
            (status === "all" || p.fulfillment?.status === status),
        )
        .map((p) => (
          <Card key={p.id} className="course-panel">
            <p className="eyebrow">
              {p.environment} · Purchased ₹{p.amount_minor / 100}
            </p>
            <h2>
              <bdi>{p.official_name}</bdi>
            </h2>
            <p>
              {p.email} · {storeOffers.find((o) => o.id === p.offer)?.title}
            </p>
            <p>Delivery: {p.fulfillment?.status.replaceAll("_", " ")}</p>
            {p.offer === "linkedin" && (
              <>
                <p>
                  Profile:{" "}
                  {p.fulfillment?.linkedin_url ? (
                    <a
                      href={p.fulfillment.linkedin_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open public LinkedIn profile
                    </a>
                  ) : (
                    "Awaiting learner URL"
                  )}
                </p>
                <p className="store-feedback">{p.fulfillment?.student_note}</p>
              </>
            )}
            {p.offer === "internship" ? (
              <>
                <p>
                  {p.batch_code} · {p.domain_title}
                </p>
                {p.application_id ? (
                  <Button asChild variant="outline">
                    <Link href="/admin?view=applications">
                      Review internship application
                    </Link>
                  </Button>
                ) : (
                  <p>Sandbox purchase: no live application created.</p>
                )}
              </>
            ) : (
              <form
                className="course-form"
                action={(form) =>
                  run(async () => {
                    await call({
                      action: "fulfill",
                      id: p.id,
                      status: form.get("status"),
                      feedback: form.get("feedback"),
                    });
                  })
                }
              >
                <label>
                  Student-visible feedback
                  <textarea
                    name="feedback"
                    defaultValue={p.fulfillment?.feedback}
                    maxLength={8000}
                  />
                </label>
                <label>
                  Delivery status
                  <select
                    name="status"
                    defaultValue={
                      p.fulfillment?.status === "ready"
                        ? "ready"
                        : "in_progress"
                    }
                  >
                    <option value="in_progress">In progress</option>
                    <option value="ready">Ready</option>
                  </select>
                </label>
                <Button variant="outline" disabled={busy}>
                  Save service update
                </Button>
              </form>
            )}
            {p.offer === "appreciation" && (
              <form
                className="course-form"
                action={(form) =>
                  run(async () => {
                    const file = form.get("file");
                    if (!(file instanceof File) || !file.size)
                      throw Error("Choose an approved PDF letter.");
                    const prepared = await call({
                      action: "prepare_letter",
                      id: p.id,
                      byte_size: file.size,
                    });
                    const uploaded = await fetch(prepared.url, {
                      method: "PUT",
                      headers: { "Content-Type": "application/pdf" },
                      body: file,
                    });
                    if (!uploaded.ok) throw Error("Letter upload failed.");
                    await call({ action: "finish_letter", id: prepared.id });
                  })
                }
              >
                <label>
                  Approved letter PDF · up to 10 MB
                  <input
                    name="file"
                    type="file"
                    accept="application/pdf,.pdf"
                    required
                  />
                </label>
                <p>
                  Prepare this letter for <bdi>{p.official_name}</bdi>.
                  Publishing makes it available privately to this learner.
                </p>
                <Button disabled={busy}>
                  Upload and publish approved letter
                </Button>
              </form>
            )}
          </Card>
        ))}
    </div>
  );
}
