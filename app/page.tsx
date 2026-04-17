import Link from "next/link";
import { listPublishedPosts } from "../lib/posts";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const posts = await listPublishedPosts();

  return (
    <main className="page-shell">
      <section className="panel hero">
        <h1>Obsidian Blog Web</h1>
        <p>服务端已经就绪。插件发布的文章会直接出现在这里。</p>
      </section>

      {posts.length === 0 ? (
        <section className="panel empty-state">
          还没有文章。先从 Obsidian 插件发布一篇测试文章。
        </section>
      ) : (
        <ul className="post-list">
          {posts.map((post) => (
            <li key={post.id} className="panel post-item">
              <div className="meta">{post.updatedAt}</div>
              <h2>
                <Link href={`/posts/${post.id}`}>{post.title}</Link>
              </h2>
              <p>{post.summary || "暂无摘要"}</p>
              <div className="meta">
                {post.relativeFilePath} · {post.localRootPath}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
