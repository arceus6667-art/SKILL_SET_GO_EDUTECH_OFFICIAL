export const storeOffers = [
  {
    id: "linkedin",
    title: "LinkedIn Profile Enhancement",
    price: 150,
    description:
      "A profile review with suggestions for your headline, About section and profile content.",
  },
  {
    id: "appreciation",
    title: "Letter of Appreciation",
    price: 50,
    description:
      "An approved letter prepared by staff under your confirmed official name.",
  },
  {
    id: "internship",
    title: "Internship Enrollment",
    price: 1000,
    description: "₹1,000 enrollment · Four weeks · All internship domains.",
  },
] as const;
export type StoreOffer = (typeof storeOffers)[number]["id"];
export type StorePurchase = {
  id: string;
  enrollment_id: string;
  offer: StoreOffer;
  environment: "sandbox" | "production";
  status: "pending" | "paid";
  amount_minor: number;
  currency: string;
  official_name: string;
  email: string;
  phone: string;
  batch_id: string | null;
  domain_id: string | null;
  batch_code?: string;
  domain_title?: string;
  application_id: string | null;
  paid_at: string | null;
  fulfillment: {
    status: "requested" | "in_progress" | "ready";
    linkedin_url?: string;
    student_note?: string;
    feedback?: string;
    object_path?: string;
  } | null;
};
export type StoreState = {
  opens_at: string;
  is_open: boolean;
  server_now: string;
  purchases: StorePurchase[];
  batches: { id: string; code: string; starts_at: string }[];
  domains: { id: string; title: string }[];
};
export const storeReturnPath =
  "/courses/power-bi-applied-analytics/portal?tab=stores";
export function validStoreOrder(id: unknown): id is string {
  return (
    typeof id === "string" &&
    /^ssgs_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
  );
}
export function verifiedStoreOrder(
  order: {
    order_id?: string;
    order_amount?: number;
    order_currency?: string;
    order_status?: string;
  },
  id: string,
  purchase: Pick<StorePurchase, "amount_minor" | "currency">,
) {
  return (
    order.order_id === id &&
    Number(order.order_amount) * 100 === purchase.amount_minor &&
    order.order_currency === purchase.currency &&
    order.order_currency === "INR"
  );
}
