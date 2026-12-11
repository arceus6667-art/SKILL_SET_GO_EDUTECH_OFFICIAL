"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import Link from "next/link";
import { CheckCircle2, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  storeOffers,
  type StoreState,
  type StoreOffer,
} from "@/lib/store-model";
import "@/components/cashfree-checkout";
async function request(data: Record<string, unknown>) {
  const response = await fetch("/api/courses/store", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Please retry.");
  return result;
}
export function CourseStore({
  state,
  mode,
  returnOrder,
}: {
  state: StoreState;
  mode: string | null;
  returnOrder?: string;
}) {
  const router = useRouter(),
    lock = useRef(false);
  const [busy, setBusy] = useState<string | null>(null),
    [message, setMessage] = useState<Record<string, string>>({}),
    [phone, setPhone] = useState("");
  const [batch, setBatch] = useState(""),
    [domain, setDomain] = useState("");
  const [confirming, setConfirming] = useState<string | null>(
    returnOrder ? "return" : null,
  );
  async function confirm(id: string, key: string) {
    setConfirming(key);
    for (let i = 0; i < 4; i++) {
      const result = await request({ action: "confirm", order_id: id });
      if (result.paid) {
        setConfirming(null);
        setMessage((m) => ({ ...m, [key]: "Payment confirmed." }));
        router.refresh();
        return;
      }
      if (result.status === "closed") break;
      if (i < 3) await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    setConfirming(null);
    setMessage((m) => ({
      ...m,
      [key]:
        "Confirming payment. Try again to resume the same checkout. Contact support if money was debited.",
    }));
  }
  useEffect(() => {
    if (!returnOrder) return;
    let mounted = true;
    request({ action: "confirm", order_id: returnOrder })
      .then((result) => {
        if (mounted) {
          setMessage((m) => ({
            ...m,
            return: result.paid
              ? "Payment confirmed."
              : "Confirming payment. Refresh Stores shortly or resume the same offer to check again.",
          }));
          router.refresh();
        }
      })
      .catch((e) => {
        if (mounted) setMessage((m) => ({ ...m, return: e.message }));
      })
      .finally(() => {
        if (mounted) setConfirming(null);
      });
    return () => {
      mounted = false;
    };
  }, [returnOrder, router]);
  async function buy(offer: StoreOffer, form: FormData) {
    if (lock.current) return;
    lock.current = true;
    setBusy(offer);
    setMessage((m) => ({ ...m, [offer]: "" }));
    try {
      if (!window.Cashfree)
        throw Error(
          "Secure checkout is loading. Please try again in a moment.",
        );
      const result = await request({
        action: "checkout",
        offer,
        phone,
        batch_id: batch,
        domain_id: domain,
        institution: form.get("institution"),
        degree: form.get("degree"),
        academic_year: form.get("academic_year"),
        policies_accepted: form.get("policies") === "on",
      });
      if (result.paid) {
        router.refresh();
        return;
      }
      const checkout = await window.Cashfree({ mode: result.mode }).checkout({
        paymentSessionId: result.sessionId,
        redirectTarget: "_modal",
      });
      // The SDK outcome is advisory. Only server reconciliation grants Purchased.
      await confirm(result.orderId, offer);
      if (checkout?.error)
        setMessage((m) => ({
          ...m,
          [offer]: checkout.error?.message || "Checkout cancelled. Try again.",
        }));
    } catch (e) {
      setConfirming(null);
      setMessage((m) => ({
        ...m,
        [offer]: e instanceof Error ? e.message : "Checkout failed. Try again.",
      }));
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }
  return (
    <section aria-labelledby="stores-heading" className="course-store">
      <Script
        src="https://sdk.cashfree.com/js/v3/cashfree.js"
        strategy="afterInteractive"
      />
      <div>
        <p className="eyebrow">A little extra, if you need it</p>
        <h2 id="stores-heading">Your course Stores</h2>
        <p>
          All offers are optional. Your learning progress, exam access and
          28-hour certificate depend only on academic requirements.
        </p>
      </div>
      {mode === "sandbox" && (
        <p className="course-status">
          Sandbox checkout · Test purchases do not enroll you in a live
          internship.
        </p>
      )}
      {!mode && (
        <p role="status">
          Checkout is not configured in this environment. You can continue all
          your course work.
        </p>
      )}
      <Card className="course-panel">
        <label htmlFor="store-phone">Mobile number for Cashfree checkout</label>
        <input
          id="store-phone"
          inputMode="tel"
          type="tel"
          autoComplete="tel-national"
          value={phone}
          onChange={(e) =>
            setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
          }
          placeholder="10-digit Indian mobile number"
          maxLength={10}
        />
        <small>Used to create your secure payment order.</small>
      </Card>
      {(confirming === "return" || message.return) && (
        <p role="status">
          {confirming === "return" ? "Confirming payment" : message.return}
        </p>
      )}
      <div className="store-grid">
        {storeOffers.map((offer) => {
          const purchases = state.purchases.filter(
            (p) => p.offer === offer.id && p.environment === mode,
          );
          const purchase = purchases.find(
            (p) => offer.id !== "internship" || p.batch_id === batch,
          );
          const paid = purchase?.status === "paid";
          const closed = offer.id === "internship" && !state.is_open;
          const delivery = purchase?.fulfillment;
          return (
            <Card key={offer.id} className="course-panel store-card">
              <ShoppingBag size={23} aria-hidden="true" />
              <h3>{offer.title}</h3>
              <p>{offer.description}</p>
              <strong className="store-price">
                ₹{offer.price} <small>INR · one-time</small>
              </strong>
              <form
                action={(form) => buy(offer.id, form)}
                className="course-form"
              >
                {offer.id === "internship" && (
                  <>
                    {closed && (
                      <p>
                        Internship batches open on{" "}
                        {new Intl.DateTimeFormat("en-IN", {
                          day: "numeric",
                          month: "long",
                          timeZone: "Asia/Kolkata",
                        }).format(new Date(state.opens_at))}
                      </p>
                    )}
                    <small>
                      Opens{" "}
                      {new Intl.DateTimeFormat("en-IN", {
                        dateStyle: "long",
                        timeStyle: "short",
                        timeZone: "Asia/Kolkata",
                      }).format(new Date(state.opens_at))}{" "}
                      IST.
                    </small>
                    <label>
                      Domain
                      <select
                        required
                        value={domain}
                        onChange={(e) => setDomain(e.target.value)}
                        disabled={closed || busy !== null}
                      >
                        <option value="">Choose a domain</option>
                        {state.domains.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Batch
                      <select
                        required
                        value={batch}
                        onChange={(e) => {
                          setBatch(e.target.value);
                          const p = purchases.find(
                            (p) => p.batch_id === e.target.value,
                          );
                          if (p?.domain_id) setDomain(p.domain_id);
                        }}
                        disabled={closed || busy !== null}
                      >
                        <option value="">Choose an available batch</option>
                        {state.batches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!closed && !state.batches.length && (
                      <p>No batches available. Please check again later.</p>
                    )}
                    {!paid && !closed && (
                      <>
                        <label>
                          Institution
                          <input name="institution" required maxLength={180} />
                        </label>
                        <label>
                          Degree / qualification
                          <input name="degree" required maxLength={180} />
                        </label>
                        <label>
                          Academic year
                          <input name="academic_year" required maxLength={50} />
                        </label>
                        <label className="store-policy">
                          <input name="policies" type="checkbox" required />
                          <span>
                            I accept the{" "}
                            <Link href="/terms-and-conditions" target="_blank">
                              terms
                            </Link>
                            ,{" "}
                            <Link href="/privacy-policy" target="_blank">
                              privacy
                            </Link>{" "}
                            and{" "}
                            <Link href="/refund-policy" target="_blank">
                              refund policy
                            </Link>
                            .
                          </span>
                        </label>
                        <small>
                          Payment submits an internship application. Staff
                          validate your details before portal access.
                        </small>
                      </>
                    )}
                  </>
                )}
                {paid ? (
                  <p className="store-purchased">
                    <CheckCircle2 size={20} aria-hidden="true" />
                    Purchased
                  </p>
                ) : (
                  <Button
                    type="submit"
                    variant="accent"
                    disabled={
                      !mode ||
                      busy !== null ||
                      closed ||
                      (offer.id === "internship" && !state.batches.length)
                    }
                  >
                    {busy === offer.id
                      ? confirming === offer.id
                        ? "Confirming payment"
                        : "Opening checkout…"
                      : message[offer.id]
                        ? "Try again"
                        : "Buy Now"}
                  </Button>
                )}
              </form>
              <p role="status" aria-live="polite">
                {message[offer.id]}
              </p>
              {paid && (
                <div className="store-delivery">
                  <p>
                    Service delivery:{" "}
                    <strong>
                      {delivery?.status === "ready"
                        ? "Ready"
                        : delivery?.status === "in_progress"
                          ? "In progress"
                          : "Requested"}
                    </strong>
                  </p>
                  {offer.id === "linkedin" && (
                    <form
                      className="course-form"
                      action={async (form) => {
                        try {
                          await request({
                            action: "linkedin",
                            id: purchase.id,
                            url: form.get("url"),
                            note: form.get("note"),
                          });
                          setMessage((m) => ({
                            ...m,
                            linkedin: "Profile submitted for staff review.",
                          }));
                          router.refresh();
                        } catch (e) {
                          setMessage((m) => ({
                            ...m,
                            linkedin:
                              e instanceof Error ? e.message : "Please retry.",
                          }));
                        }
                      }}
                    >
                      <label>
                        Public LinkedIn profile URL
                        <input
                          name="url"
                          type="url"
                          required
                          placeholder="https://www.linkedin.com/in/your-name"
                          defaultValue={delivery?.linkedin_url}
                          maxLength={1000}
                        />
                      </label>
                      <label>
                        Optional note
                        <textarea
                          name="note"
                          defaultValue={delivery?.student_note}
                          maxLength={2000}
                        />
                      </label>
                      <Button variant="outline">
                        Submit profile for review
                      </Button>
                    </form>
                  )}
                  {delivery?.feedback && (
                    <p className="store-feedback">{delivery.feedback}</p>
                  )}
                  {offer.id === "appreciation" &&
                    delivery?.status === "ready" &&
                    delivery.object_path && (
                      <Button asChild variant="outline">
                        <a href={`/courses/store-letter/${purchase.id}`}>
                          Download letter
                        </a>
                      </Button>
                    )}
                </div>
              )}
              {offer.id === "internship" &&
                purchases.some((p) => p.status === "paid") && (
                  <div>
                    <h4>Your purchased batches</h4>
                    {purchases
                      .filter((p) => p.status === "paid")
                      .map((p) => (
                        <p key={p.id} className="store-purchased">
                          <CheckCircle2 size={18} aria-hidden="true" />
                          Purchased · {p.batch_code} · {p.domain_title}
                          {p.environment === "sandbox"
                            ? " · Sandbox"
                            : " · Application submitted for staff validation"}
                        </p>
                      ))}
                  </div>
                )}
            </Card>
          );
        })}
      </div>
      <Card className="course-panel">
        <h3>Merchandise</h3>
        <p>Merchandise is coming soon.</p>
      </Card>
    </section>
  );
}
