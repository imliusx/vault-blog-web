import { NextResponse } from "next/server";
import { unpublishPost } from "../../../../lib/posts";

function isAuthorized(request: Request): boolean {
  const token = process.env.PUBLISH_TOKEN || "dev-token";
  const header = request.headers.get("authorization");
  return header === `Bearer ${token}`;
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as { id?: string };

  if (!body.id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const post = await unpublishPost(body.id);

  if (!post) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }

  return NextResponse.json({ id: post.id, status: post.status });
}
