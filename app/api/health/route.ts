import { NextResponse } from "next/server";
import { currentDateTime } from "../../../lib/datetime";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "vault-blog-web",
    timestamp: currentDateTime()
  });
}
