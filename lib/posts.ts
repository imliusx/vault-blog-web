import Database from "better-sqlite3";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { currentDateTime, normalizeDateTime } from "./datetime";

export type StoredPost = {
  id: string;
  siteId: string;
  title: string;
  slug?: string;
  summary: string;
  markdown: string;
  contentHash: string;
  relativeFilePath: string;
  localRootPath: string;
  status: "published" | "unpublished";
  createdAt: string;
  updatedAt: string;
};

type PublishPayload = {
  siteId?: string;
  title: string;
  summary?: string;
  markdown: string;
  contentHash: string;
  relativeFilePath: string;
  localRootPath: string;
};

type LegacyStoredPost = StoredPost & { slug?: string };

type PostRow = {
  id: string;
  site_id: string;
  title: string;
  slug: string | null;
  summary: string;
  markdown: string;
  content_hash: string;
  relative_file_path: string;
  local_root_path: string;
  status: "published" | "unpublished";
  created_at: string;
  updated_at: string;
};

export type PostStatusRecord = {
  id: string;
  siteId: string;
  title: string;
  status: "published" | "unpublished";
  lastPublishedAt: string;
  contentHash: string;
  relativeFilePath: string;
  localRootPath: string;
};

declare global {
  var __obsidianBlogDb: Database.Database | undefined;
}

function hashContent(input: string): string {
  let hash = 0;

  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 31 + input.charCodeAt(index)) | 0;
  }

  return `h${Math.abs(hash)}`;
}

function findProjectRoot(startDir: string): string | null {
  let current = startDir;

  for (;;) {
    const packageFile = path.join(current, "package.json");
    const dbFile = path.join(current, "data", "posts.db");
    const jsonFile = path.join(current, "data", "posts.json");

    if (existsSync(dbFile) || existsSync(jsonFile)) {
      return current;
    }

    if (existsSync(packageFile)) {
      try {
        const packageJson = JSON.parse(readFileSync(packageFile, "utf8")) as { name?: string };
        if (packageJson.name === "vault-blog-web") {
          return current;
        }
      } catch {
        // Ignore malformed package.json during upward search.
      }
    }

    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function resolveDataDir(): string {
  if (process.env.OBSIDIAN_BLOG_DATA_DIR) {
    const configured = process.env.OBSIDIAN_BLOG_DATA_DIR;
    return path.extname(configured) === ".db" ? path.dirname(configured) : configured;
  }

  const candidates = [process.cwd(), __dirname];

  for (const candidate of candidates) {
    const root = findProjectRoot(candidate);
    if (root) {
      return path.join(root, "data");
    }
  }

  return path.join(process.cwd(), "data");
}

function resolveDbFile(): string {
  if (process.env.OBSIDIAN_BLOG_DATA_DIR) {
    const configured = process.env.OBSIDIAN_BLOG_DATA_DIR;
    return path.extname(configured) === ".db" ? configured : path.join(configured, "posts.db");
  }

  return path.join(resolveDataDir(), "posts.db");
}

const dataDir = resolveDataDir();
const dbFile = resolveDbFile();
const legacyPostsFile = path.join(dataDir, "posts.json");

function mapRow(row: PostRow): StoredPost {
  return {
    id: row.id,
    siteId: row.site_id,
    title: row.title,
    slug: row.slug ?? undefined,
    summary: row.summary,
    markdown: row.markdown,
    contentHash: row.content_hash,
    relativeFilePath: row.relative_file_path,
    localRootPath: row.local_root_path,
    status: row.status,
    createdAt: normalizeDateTime(row.created_at),
    updatedAt: normalizeDateTime(row.updated_at)
  };
}

function ensureSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL,
      title TEXT NOT NULL,
      slug TEXT,
      summary TEXT NOT NULL DEFAULT '',
      markdown TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      relative_file_path TEXT NOT NULL,
      local_root_path TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('published', 'unpublished')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS posts_local_path_unique
      ON posts(local_root_path, relative_file_path);

    CREATE INDEX IF NOT EXISTS posts_status_updated_idx
      ON posts(status, updated_at DESC);

    CREATE INDEX IF NOT EXISTS posts_site_path_idx
      ON posts(site_id, local_root_path, relative_file_path);
  `);
}

function normalizeStoredTimestamps(db: Database.Database) {
  const rows = db
    .prepare(
      `
        SELECT id, created_at, updated_at
        FROM posts
        WHERE instr(created_at, 'T') > 0
           OR instr(updated_at, 'T') > 0
      `
    )
    .all() as Array<{ id: string; created_at: string; updated_at: string }>;

  if (rows.length === 0) {
    return;
  }

  const update = db.prepare(
    `
      UPDATE posts
      SET created_at = ?,
          updated_at = ?
      WHERE id = ?
    `
  );

  const normalize = db.transaction((entries: Array<{ id: string; created_at: string; updated_at: string }>) => {
    for (const entry of entries) {
      update.run(normalizeDateTime(entry.created_at), normalizeDateTime(entry.updated_at), entry.id);
    }
  });

  normalize(rows);
}

function migrateLegacyJson(db: Database.Database) {
  const countRow = db.prepare("SELECT COUNT(*) AS count FROM posts").get() as { count: number };
  if (countRow.count > 0 || !existsSync(legacyPostsFile)) {
    return;
  }

  const raw = readFileSync(legacyPostsFile, "utf8");
  const posts = JSON.parse(raw) as LegacyStoredPost[];
  if (!Array.isArray(posts) || posts.length === 0) {
    return;
  }

  const insert = db.prepare(`
    INSERT OR IGNORE INTO posts (
      id,
      site_id,
      title,
      slug,
      summary,
      markdown,
      content_hash,
      relative_file_path,
      local_root_path,
      status,
      created_at,
      updated_at
    ) VALUES (
      @id,
      @site_id,
      @title,
      @slug,
      @summary,
      @markdown,
      @content_hash,
      @relative_file_path,
      @local_root_path,
      @status,
      @created_at,
      @updated_at
    )
  `);

  const migrate = db.transaction((legacyPosts: LegacyStoredPost[]) => {
    for (const post of legacyPosts) {
      insert.run({
        id: post.id,
        site_id: post.siteId || "default-site",
        title: post.title,
        slug: post.slug ?? null,
        summary: post.summary ?? "",
        markdown: post.markdown,
        content_hash: post.contentHash || hashContent(post.markdown),
        relative_file_path: post.relativeFilePath,
        local_root_path: post.localRootPath,
        status: post.status ?? "published",
        created_at: normalizeDateTime(post.createdAt ?? post.updatedAt ?? currentDateTime()),
        updated_at: normalizeDateTime(post.updatedAt ?? post.createdAt ?? currentDateTime())
      });
    }
  });

  migrate(posts);
}

function getDb() {
  if (!globalThis.__obsidianBlogDb) {
    mkdirSync(path.dirname(dbFile), { recursive: true });
    const db = new Database(dbFile);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    ensureSchema(db);
    migrateLegacyJson(db);
    normalizeStoredTimestamps(db);
    globalThis.__obsidianBlogDb = db;
  }

  return globalThis.__obsidianBlogDb;
}

export async function listPublishedPosts(): Promise<StoredPost[]> {
  const rows = getDb()
    .prepare(
      `
        SELECT *
        FROM posts
        WHERE status = 'published'
        ORDER BY updated_at DESC
      `
    )
    .all() as PostRow[];

  return rows.map(mapRow);
}

export async function findPostById(id: string): Promise<StoredPost | null> {
  const row = getDb().prepare("SELECT * FROM posts WHERE id = ? LIMIT 1").get(id) as PostRow | undefined;
  return row ? mapRow(row) : null;
}

export async function findPostStatusByPath(input: {
  siteId?: string;
  relativeFilePath: string;
  localRootPath: string;
}): Promise<PostStatusRecord | null> {
  const row = (
    input.siteId
      ? getDb()
          .prepare(
            `
              SELECT *
              FROM posts
              WHERE site_id = ?
                AND relative_file_path = ?
                AND local_root_path = ?
              LIMIT 1
            `
          )
          .get(input.siteId, input.relativeFilePath, input.localRootPath)
      : getDb()
          .prepare(
            `
              SELECT *
              FROM posts
              WHERE relative_file_path = ?
                AND local_root_path = ?
              LIMIT 1
            `
          )
          .get(input.relativeFilePath, input.localRootPath)
  ) as PostRow | undefined;

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    siteId: row.site_id,
    title: row.title,
    status: row.status,
    lastPublishedAt: row.updated_at,
    contentHash: row.content_hash || hashContent(row.markdown),
    relativeFilePath: row.relative_file_path,
    localRootPath: row.local_root_path
  };
}

export async function publishPost(payload: PublishPayload): Promise<StoredPost> {
  const db = getDb();
  const now = currentDateTime();
  const existing = db
    .prepare(
      `
        SELECT *
        FROM posts
        WHERE relative_file_path = ?
          AND local_root_path = ?
        LIMIT 1
      `
    )
    .get(payload.relativeFilePath, payload.localRootPath) as PostRow | undefined;

  if (existing) {
    db.prepare(
      `
        UPDATE posts
        SET site_id = ?,
            title = ?,
            summary = ?,
            markdown = ?,
            content_hash = ?,
            status = 'published',
            updated_at = ?
        WHERE id = ?
      `
    ).run(
      payload.siteId || existing.site_id || "default-site",
      payload.title,
      payload.summary ?? "",
      payload.markdown,
      payload.contentHash,
      now,
      existing.id
    );

    return {
      ...mapRow(existing),
      siteId: payload.siteId || existing.site_id || "default-site",
      title: payload.title,
      summary: payload.summary ?? "",
      markdown: payload.markdown,
      contentHash: payload.contentHash,
      status: "published",
      updatedAt: now
    };
  }

  const created: StoredPost = {
    id: crypto.randomUUID(),
    siteId: payload.siteId || "default-site",
    title: payload.title,
    summary: payload.summary ?? "",
    markdown: payload.markdown,
    contentHash: payload.contentHash,
    relativeFilePath: payload.relativeFilePath,
    localRootPath: payload.localRootPath,
    status: "published",
    createdAt: now,
    updatedAt: now
  };

  db.prepare(
    `
      INSERT INTO posts (
        id,
        site_id,
        title,
        slug,
        summary,
        markdown,
        content_hash,
        relative_file_path,
        local_root_path,
        status,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(
    created.id,
    created.siteId,
    created.title,
    created.slug ?? null,
    created.summary,
    created.markdown,
    created.contentHash,
    created.relativeFilePath,
    created.localRootPath,
    created.status,
    created.createdAt,
    created.updatedAt
  );

  return created;
}

export async function unpublishPost(id: string): Promise<StoredPost | null> {
  const db = getDb();
  const existing = db.prepare("SELECT * FROM posts WHERE id = ? LIMIT 1").get(id) as PostRow | undefined;

  if (!existing) {
    return null;
  }

  const updatedAt = currentDateTime();
  db.prepare(
    `
      UPDATE posts
      SET status = 'unpublished',
          updated_at = ?
      WHERE id = ?
    `
  ).run(updatedAt, id);

  return {
    ...mapRow(existing),
    status: "unpublished",
    updatedAt
  };
}
