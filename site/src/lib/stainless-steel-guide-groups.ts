export const STAINLESS_STEEL_GUIDES_PER_PAGE = 5;

export const stainlessSteelGuideCategorySections = [
  {
    id: "grade-application",
    href: "/resources/stainless-steel-guides/grade-application",
    navLabel: "Grade & Application Guides",
    buttonLabel: "Grade Guides",
    label: "Stainless Steel Grade & Application Guides",
    eyebrow: "Grade and application decisions",
    title: "Stainless Steel Grade & Application Guides",
    description:
      "Start here when the decision depends on grade family, service environment, corrosion exposure, or where the stainless steel will be used.",
    articleSlugs: [
      "is-304-stainless-steel-magnetic",
      "304-vs-316-stainless-steel",
      "304-vs-316l-food-equipment-upgrade",
      "201-vs-304-stainless-steel",
    ],
  },
  {
    id: "surface-fabrication",
    href: "/resources/stainless-steel-guides/surface-fabrication",
    navLabel: "Finish & Fabrication Guides",
    buttonLabel: "Finish Guides",
    label: "Surface Finish & Fabrication Guides",
    eyebrow: "Finish and processing routes",
    title: "Surface Finish & Fabrication Guides",
    description:
      "Use these guides when surface appearance, protective film, welding, bending, cutting, forming, or post-processing risk matters.",
    articleSlugs: [
      "8k-vs-10k-vs-12k-mirror-stainless-steel",
      "stainless-steel-sheet-sizes-for-elevator-panels",
      "stainless-steel-finish-variation-between-batches",
      "stainless-steel-protective-film-selection-guide",
      "2b-vs-ba-surface-finish",
      "no4-vs-hairline-finish",
      "what-is-cold-rolling-stainless-steel",
    ],
  },
  {
    id: "standards-buying",
    href: "/resources/stainless-steel-guides/standards-buying",
    navLabel: "Standards, Inspection & Buying Guides",
    buttonLabel: "Buying Guides",
    label: "Standards, Inspection & Buying Guides",
    eyebrow: "Proof before purchase and release",
    title: "Standards, Inspection & Buying Guides",
    description:
      "Review standards, tolerances, MTCs, inspection routes, export documents, supplier checks, and buying controls before an order is released.",
    articleSlugs: [
      "how-to-compare-stainless-steel-coil-quotes",
      "brazil-hot-rolled-stainless-steel-anti-dumping",
      "choose-stainless-steel-supplier-china",
      "food-grade-stainless-steel-certified-or-labeled",
      "how-to-read-mill-test-certificate",
      "stainless-steel-samples-mtc-certificate-of-origin",
    ],
  },
] as const;

export function getGuideSectionForArticle(slug: string) {
  return stainlessSteelGuideCategorySections.find((section) =>
    section.articleSlugs.some((item) => item === slug)
  );
}

export function getOrderedGuides<T extends { slug: string; publishedAt?: string }>(
  articles: T[],
  slugs: readonly string[]
) {
  const bySlug = new Map(articles.map((article) => [article.slug, article]));
  return slugs
    .map((slug) => bySlug.get(slug))
    .filter((article): article is T => Boolean(article))
    .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
}

export const featuredGuideSlugs = stainlessSteelGuideCategorySections.flatMap(
  (section) => section.articleSlugs
);

export const allStainlessSteelGuidesCategory = {
  id: "all-guides",
  href: "/resources/stainless-steel-guides/all-guides",
  navLabel: "Browse All Guides",
  buttonLabel: "Guides",
  label: "Browse All Guides",
  eyebrow: "Browse All Guides",
  title: "Featured Stainless Steel Guide Articles",
  description:
    "Browse practical stainless steel guide articles for grade comparison, surface finish selection, fabrication questions, MTC review, sample checks, certificate of origin support, and export buying decisions.",
  articleSlugs: featuredGuideSlugs,
} as const;

export type StainlessSteelGuideCategoryId =
  (typeof stainlessSteelGuideCategorySections)[number]["id"];

export function getStainlessSteelGuideCategoryById(categoryId: string) {
  return stainlessSteelGuideCategorySections.find(
    (category) => category.id === categoryId
  );
}

export function getStainlessSteelGuidePageCategoryById(categoryId: string) {
  if (categoryId === allStainlessSteelGuidesCategory.id) {
    return allStainlessSteelGuidesCategory;
  }

  return getStainlessSteelGuideCategoryById(categoryId);
}
