import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  CURATED_PRESS_ARTICLES,
  type ArticlePublic,
} from "@/lib/pressFallback";
import {
  buildPageMetadata,
  getBlogPostingJsonLd,
  getBreadcrumbJsonLd,
} from "@/lib/seo";
import BlogArticleClient from "./BlogArticleClient";

interface ArticleApiRecord extends ArticlePublic {
  updatedAt?: string;
}

async function fetchPublishedArticle(
  slug: string,
): Promise<ArticleApiRecord | null> {
  const apiUrl = (
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
  ).replace(/\/+$/, "");

  try {
    const res = await fetch(
      `${apiUrl}/api/v1/press/published/${encodeURIComponent(slug)}`,
      {
        signal: AbortSignal.timeout(3000),
        next: { revalidate: 300 },
      },
    );
    if (res.ok) {
      const data: ArticleApiRecord = await res.json();
      if (data?.title) return data;
    }
  } catch {
    // Graceful fallback to curated press articles during offline/CI builds
  }

  return (
    CURATED_PRESS_ARTICLES.find((article) => article.slug === slug) ?? null
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await fetchPublishedArticle(slug);

  if (!article) {
    return buildPageMetadata({
      title: "Article",
      description:
        "Read departmental news, engineering insights, and student stories from IESA Press at the University of Ibadan.",
      path: `/blog/${slug}`,
      ogType: "article",
    });
  }

  const description =
    article.excerpt?.trim() ||
    `${article.title} — published by IESA Press, Department of Industrial & Production Engineering, University of Ibadan.`;

  return buildPageMetadata({
    title: article.title,
    description,
    path: `/blog/${slug}`,
    ogType: "article",
    image: article.coverImageUrl || "/og-image.png",
    imageAlt: article.title,
    publishedTime: article.publishedAt || article.createdAt,
    modifiedTime: article.updatedAt || article.publishedAt || article.createdAt,
    authors: article.authorName ? [article.authorName] : ["IESA UI Press"],
    keywords: article.tags?.length ? article.tags : undefined,
  });
}

export default async function BlogArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await fetchPublishedArticle(slug);

  return (
    <>
      {article && (
        <JsonLd
          data={[
            getBlogPostingJsonLd({
              slug: article.slug || slug,
              title: article.title,
              description:
                article.excerpt?.trim() ||
                `${article.title} — published by IESA UI Press.`,
              image: article.coverImageUrl,
              datePublished: article.publishedAt || article.createdAt,
              dateModified:
                article.updatedAt || article.publishedAt || article.createdAt,
              authorName: article.authorName,
              category: article.category,
              tags: article.tags,
            }),
            getBreadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "Blog & Press", path: "/blog" },
              { name: article.title, path: `/blog/${slug}` },
            ]),
          ]}
        />
      )}
      <BlogArticleClient />
    </>
  );
}
