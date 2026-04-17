import Link from "next/link";
import { notFound } from "next/navigation";
import { findPostById } from "../../../lib/posts";

export const dynamic = "force-dynamic";

export default async function PostPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const post = await findPostById(id);

  if (!post || post.status !== "published") {
    notFound();
  }

  return (
    <main className="page-shell">
      <Link href="/">返回首页</Link>
      <article className="panel article">
        <h1>{post.title}</h1>
        <div className="meta">
          {post.updatedAt} · {post.relativeFilePath}
        </div>
        <pre>{post.markdown}</pre>
      </article>
    </main>
  );
}
