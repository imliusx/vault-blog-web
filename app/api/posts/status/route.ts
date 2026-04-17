import { NextResponse } from "next/server";
import { findPostStatusByPath } from "../../../../lib/posts";

function isAuthorized(request: Request): boolean {
  const token = process.env.PUBLISH_TOKEN || "dev-token";
  const header = request.headers.get("authorization");
  return header === `Bearer ${token}`;
}

function isSafeRelativePath(input: string): boolean {
  return Boolean(input) && !input.startsWith("/") && !input.includes("..");
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const siteId = searchParams.get("siteId") ?? undefined;
  const relativeFilePath = searchParams.get("relativeFilePath");
  const localRootPath = searchParams.get("localRootPath");

  if (!relativeFilePath || !localRootPath) {
    return NextResponse.json({ error: "Missing query parameters" }, { status: 400 });
  }

  if (!isSafeRelativePath(relativeFilePath) || !isSafeRelativePath(localRootPath)) {
    return NextResponse.json({ error: "Invalid local path" }, { status: 400 });
  }

  const record = await findPostStatusByPath({
    siteId,
    relativeFilePath,
    localRootPath
  });

  if (!record) {
    return NextResponse.json({ found: false });
  }

  return NextResponse.json({
    found: true,
    ...record
  });
}
