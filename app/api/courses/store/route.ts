import { NextRequest, NextResponse } from "next/server";
import {
  storeAction,
  prepareStoreCheckout,
  confirmStoreOrder,
} from "@/lib/store-server";
import { siteUrl } from "@/lib/site-config";
import { validStoreOrder } from "@/lib/store-model";
export async function POST(request: NextRequest) {
  const reply = (body: object, status = 200) =>
    NextResponse.json(body, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (
    ![request.nextUrl.origin, new URL(siteUrl).origin].includes(
      request.headers.get("origin") ?? "",
    )
  )
    return reply({ error: "Request could not be verified." }, 403);
  if (Number(request.headers.get("content-length") || 0) > 16000)
    return reply({ error: "Request too large." }, 413);
  const input = await request.json().catch(() => null);
  if (
    !input ||
    typeof input !== "object" ||
    JSON.stringify(input).length > 16000
  )
    return reply({ error: "Invalid request." }, 400);
  try {
    if (input.action === "checkout")
      return reply(await prepareStoreCheckout(input));
    if (input.action === "confirm" && validStoreOrder(input.order_id)) {
      const own = await storeAction("order", { order_id: input.order_id });
      return reply(await confirmStoreOrder(input.order_id, own.purchase));
    }
    if (input.action === "linkedin")
      return reply(
        await storeAction("linkedin", {
          id: input.id,
          url: input.url,
          note: input.note,
        }),
      );
    return reply({ error: "Unknown store action." }, 400);
  } catch (error) {
    return reply(
      {
        error:
          error instanceof Error
            ? error.message
            : "Stores is unavailable. Please retry.",
      },
      400,
    );
  }
}
