import { NextRequest,NextResponse } from "next/server";
import { prepareCheckout } from "@/lib/cashfree";
import { siteUrl } from "@/lib/site-config";
export async function POST(request:NextRequest) {
  if (request.headers.get("origin")!==new URL(siteUrl).origin && !(process.env.NODE_ENV!=="production" && request.headers.get("origin")===request.nextUrl.origin)) return NextResponse.json({error:"Invalid origin"},{status:403});
  try {return NextResponse.json(await prepareCheckout(),{headers:{"Cache-Control":"no-store"}});}
  catch(error){return NextResponse.json({error:error instanceof Error ? error.message:"Checkout unavailable"},{status:400});}
}
