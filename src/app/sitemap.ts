import type { MetadataRoute } from "next";
import { CURATED_PRESS_ARTICLES } from "@/lib/pressFallback";
import { SITE_URL } from "@/lib/seo";

interface SitemapArticle {
  slug: string;
  publishedAt?: string;
  updatedAt?: string;
  createdAt?: string;
}

const STATIC_ROUTES: Array<{
  path: string;
  priority: number;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
}> = [
  { path: "/", priority: 1.0, changeFrequency: "weekly" },
  { path: "/about", priority: 0.9, changeFrequency: "monthly" },
  { path: "/placements", priority: 0.9, changeFrequency: "weekly" },
  { path: "/iepod", priority: 0.9, changeFrequency: "weekly" },
  { path: "/events", priority: 0.85, changeFrequency: "weekly" },
  { path: "/blog", priority: 0.85, changeFrequency: "daily" },
  { path: "/team", priority: 0.8, changeFrequency: "monthly" },
  { path: "/alumni-network", priority: 0.8, changeFrequency: "monthly" },
  { path: "/history", priority: 0.75, changeFrequency: "yearly" },
  { path: "/contact", priority: 0.7, changeFrequency: "yearly" },
];

async function fetchPublishedArticleSlugs(): Promise<SitemapArticle[]> {
  const apiUrl = (
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
  ).replace(/\/+$/, "");

  try {
    const res = await fetch(`${apiUrl}/api/v1/press/published?limit=100`, {
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 3600 },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    lastModified: now,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const liveArticles = await fetchPublishedArticleSlugs();
  const seenSlugs = new Set<string>();
  const blogEntries: MetadataRoute.Sitemap = [];

  for (const article of [...liveArticles, ...CURATED_PRESS_ARTICLES]) {
    if (!article?.slug || seenSlugs.has(article.slug)) continue;
    seenSlugs.add(article.slug);
    const rawDate =
      (article as SitemapArticle).updatedAt ||
      article.publishedAt ||
      article.createdAt;
    const parsed = rawDate ? new Date(rawDate) : now;
    blogEntries.push({
      url: `${SITE_URL}/blog/${article.slug}`,
      lastModified: Number.isNaN(parsed.getTime()) ? now : parsed,
      changeFrequency: "monthly",
      priority: 0.7,
    });
  }

  return [...staticEntries, ...blogEntries];
}
