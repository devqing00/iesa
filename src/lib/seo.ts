import type { Metadata } from "next";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://iesaui.org"
).replace(/\/+$/, "");

export const SITE_NAME = "IESA UI";
export const SITE_FULL_NAME =
  "Industrial Engineering Students' Association, University of Ibadan";
export const DEFAULT_OG_IMAGE = "/og-image.png";
export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

export const DEFAULT_KEYWORDS = [
  "IESA UI",
  "IESAUI",
  "Industrial Engineering Students Association",
  "University of Ibadan Industrial and Production Engineering",
  "UI IPE",
  "IEPOD",
  "SIWES Industrial Engineering Nigeria",
  "IT Placement Directory UI",
  "TIMP Mentorship UI",
  "Faculty of Technology University of Ibadan",
];

export const OFFICIAL_SOCIAL_LINKS = [
  "https://twitter.com/iesa_ui",
  "https://instagram.com/iesa_ui",
  "https://linkedin.com/company/iesa-ui",
];

export interface PageMetadataOptions {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  ogType?: "website" | "article";
  image?: string;
  imageAlt?: string;
  noIndex?: boolean;
  publishedTime?: string;
  modifiedTime?: string;
  authors?: string[];
}

export function absoluteUrl(path: string): string {
  if (!path) return SITE_URL;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${SITE_URL}${normalized}`;
}

export function buildPageMetadata({
  title,
  description,
  path,
  keywords,
  ogType = "website",
  image = DEFAULT_OG_IMAGE,
  imageAlt,
  noIndex = false,
  publishedTime,
  modifiedTime,
  authors,
}: PageMetadataOptions): Metadata {
  const canonical = path.startsWith("/") ? path : `/${path}`;
  const ogImageUrl = absoluteUrl(image);
  const alt = imageAlt || `${title} — ${SITE_NAME}`;

  return {
    title,
    description,
    ...(keywords?.length ? { keywords } : {}),
    alternates: {
      canonical,
    },
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      url: absoluteUrl(canonical),
      siteName: SITE_NAME,
      locale: "en_NG",
      type: ogType,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt,
        },
      ],
      ...(ogType === "article" && publishedTime ? { publishedTime } : {}),
      ...(ogType === "article" && modifiedTime ? { modifiedTime } : {}),
      ...(ogType === "article" && authors?.length ? { authors } : {}),
    },
    twitter: {
      card: "summary_large_image",
      site: "@iesa_ui",
      creator: "@iesa_ui",
      title: `${title} | ${SITE_NAME}`,
      description,
      images: [ogImageUrl],
    },
    ...(noIndex
      ? {
          robots: {
            index: false,
            follow: false,
          },
        }
      : {}),
  };
}

export function getGlobalJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": ["EducationalOrganization", "Organization"],
        "@id": ORGANIZATION_ID,
        name: SITE_FULL_NAME,
        alternateName: ["IESA UI", "IESAUI", "UI IPE", "IESA University of Ibadan"],
        url: SITE_URL,
        description:
          "Official student association of the Department of Industrial & Production Engineering, Faculty of Technology, University of Ibadan, Nigeria.",
        foundingDate: "2018",
        email: "info@iesaui.org",
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/assets/images/logo.png`,
          width: 512,
          height: 512,
        },
        image: `${SITE_URL}/og-image.png`,
        parentOrganization: {
          "@type": "CollegeOrUniversity",
          name: "University of Ibadan",
          url: "https://ui.edu.ng",
          department: {
            "@type": "Organization",
            name: "Department of Industrial and Production Engineering, Faculty of Technology",
          },
        },
        address: {
          "@type": "PostalAddress",
          streetAddress:
            "Department of Industrial and Production Engineering, Faculty of Technology, University of Ibadan",
          addressLocality: "Ibadan",
          addressRegion: "Oyo State",
          addressCountry: "NG",
        },
        areaServed: {
          "@type": "Country",
          name: "Nigeria",
        },
        sameAs: OFFICIAL_SOCIAL_LINKS,
        contactPoint: [
          {
            "@type": "ContactPoint",
            contactType: "general inquiries",
            email: "info@iesaui.org",
            availableLanguage: ["English"],
          },
          {
            "@type": "ContactPoint",
            contactType: "technical support",
            email: "support@iesaui.org",
            availableLanguage: ["English"],
          },
        ],
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        name: "IESA UI — Industrial Engineering Students' Association",
        alternateName: "iesaui®",
        url: SITE_URL,
        inLanguage: "en-NG",
        publisher: {
          "@id": ORGANIZATION_ID,
        },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_URL}/blog?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

export function getBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function getFaqJsonLd(
  items: Array<{ question: string; answer: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

export function getCollectionPageJsonLd({
  name,
  description,
  path,
  type = "CollectionPage",
}: {
  name: string;
  description: string;
  path: string;
  type?: "CollectionPage" | "AboutPage" | "ContactPage" | "Blog";
}) {
  return {
    "@context": "https://schema.org",
    "@type": type,
    name,
    description,
    url: absoluteUrl(path),
    isPartOf: {
      "@id": WEBSITE_ID,
    },
    about: {
      "@id": ORGANIZATION_ID,
    },
    publisher: {
      "@id": ORGANIZATION_ID,
    },
    inLanguage: "en-NG",
  };
}

export interface BlogPostingSchemaInput {
  slug: string;
  title: string;
  description: string;
  image?: string;
  datePublished?: string;
  dateModified?: string;
  authorName?: string;
  category?: string;
  tags?: string[];
}

export function getBlogPostingJsonLd(article: BlogPostingSchemaInput) {
  const url = absoluteUrl(`/blog/${article.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: article.title,
    description: article.description,
    url,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    image: [absoluteUrl(article.image || DEFAULT_OG_IMAGE)],
    ...(article.datePublished ? { datePublished: article.datePublished } : {}),
    ...(article.dateModified || article.datePublished
      ? { dateModified: article.dateModified || article.datePublished }
      : {}),
    author: {
      "@type": "Person",
      name: article.authorName || "IESA UI Press",
    },
    publisher: {
      "@id": ORGANIZATION_ID,
    },
    isPartOf: {
      "@id": WEBSITE_ID,
    },
    ...(article.category
      ? { articleSection: article.category.replace(/_/g, " ") }
      : {}),
    ...(article.tags?.length ? { keywords: article.tags.join(", ") } : {}),
    inLanguage: "en-NG",
  };
}
