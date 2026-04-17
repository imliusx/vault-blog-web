import { NextResponse } from "next/server";
import { publishPost } from "../../../../lib/posts";

type PublishRequest = {
  siteId?: string;
  title?: string;
  summary?: string;
  markdown?: string;
  contentHash?: string;
  relativeFilePath?: string;
  localRootPath?: string;
};

function isAuthorized(request: Request): boolean {
  const token = process.env.PUBLISH_TOKEN || "dev-token";
  const header = request.headers.get("authorization");
  return header === `Bearer ${token}`;
}

function isSafeRelativePath(input: string): boolean {
  return Boolean(input) && !input.startsWith("/") && !input.includes("..");
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as PublishRequest;

  if (!body.title || !body.markdown || !body.contentHash || !body.relativeFilePath || !body.localRootPath) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  if (!isSafeRelativePath(body.relativeFilePath) || !isSafeRelativePath(body.localRootPath)) {
    return NextResponse.json({ error: "Invalid local path" }, { status: 400 });
  }

  const post = await publishPost({
    siteId: body.siteId,
    title: body.title,
    summary: body.summary,
    markdown: body.markdown,
    contentHash: body.contentHash,
    relativeFilePath: body.relativeFilePath,
    localRootPath: body.localRootPath
  });

  return NextResponse.json({
    id: post.id,
    status: post.status,
    publishedUrl: `/posts/${post.id}`
  });
}
