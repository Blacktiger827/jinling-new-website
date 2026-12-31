import type { ReactNode } from "react";

export const guideCoverBySlug: Record<string, string> = {
  "how-to-compare-stainless-steel-coil-quotes":
    "/images/blog/how-to-compare-stainless-steel-coil-quotes/cover-clean.jpg",
  "brazil-hot-rolled-stainless-steel-anti-dumping":
    "/images/blog/brazil-hot-rolled-stainless-steel-anti-dumping/brazil-hrss-cover-clean.jpg",
  "8k-vs-10k-vs-12k-mirror-stainless-steel":
    "/images/blog/8k-vs-10k-vs-12k-mirror-stainless-steel/cover-clean.jpg",
  "choose-stainless-steel-supplier-china":
    "/images/blog/choose-stainless-steel-supplier-china/supplier-selection-cover-clean.jpg",
  "stainless-steel-finish-variation-between-batches":
    "/images/blog/stainless-steel-finish-variation-between-batches/stainless-steel-finish-variation-cover-clean.jpg",
  "stainless-steel-protective-film-selection-guide":
    "/images/blog/stainless-steel-protective-film/stainless-steel-protective-film-processing-line.jpg",
  "304-vs-316-stainless-steel":
    "/images/resources/guide-cover-grade-application-preview.webp",
  "304-vs-316l-food-equipment-upgrade":
    "/images/blog/304-vs-316l-food-equipment/304-316l-food-equipment-kitchen-preview.webp",
  "201-vs-304-stainless-steel":
    "/images/resources/guide-cover-grade-application-preview.webp",
  "2b-vs-ba-surface-finish":
    "/images/resources/guide-cover-surface-fabrication.jpg",
  "no4-vs-hairline-finish":
    "/images/resources/guide-cover-surface-fabrication.jpg",
  "what-is-cold-rolling-stainless-steel":
    "/images/blog/what-is-cold-rolling-stainless-steel/cold-rolled-stainless-steel-coil-line.jpeg",
  "how-to-read-mill-test-certificate":
    "/images/resources/guide-cover-standards-buying.jpeg",
  "stainless-steel-samples-mtc-certificate-of-origin":
    "/images/resources/guide-cover-standards-buying.jpeg",
  "food-grade-stainless-steel-certified-or-labeled":
    "/images/blog/food-grade-certified/food-grade-stainless-certified-hero.jpg",
};

export const guideCoverImageClassBySlug: Record<string, string> = {
  "how-to-read-mill-test-certificate":
    "scale-[1.18] object-cover object-[center_38%] transition duration-500 group-hover:scale-[1.21]",
  "stainless-steel-samples-mtc-certificate-of-origin":
    "scale-[1.18] object-cover object-[center_38%] transition duration-500 group-hover:scale-[1.21]",
  "food-grade-stainless-steel-certified-or-labeled":
    "object-cover object-[center_46%] transition duration-500 group-hover:scale-[1.03]",
  "304-vs-316l-food-equipment-upgrade":
    "object-cover object-[center_44%] transition duration-500 group-hover:scale-[1.03]",
};

export function getGuidePosterTitle(slug: string, title: string): ReactNode {
  if (slug === "how-to-compare-stainless-steel-coil-quotes") {
    return (
      <span className="block text-[min(1em,6.65vw)] leading-[0.95]">
        <span className="block">How to Compare</span>
        <span className="mt-[0.17em] block text-[0.78em]">Stainless Steel Coil Quotes</span>
        <span className="mt-[0.18em] block text-[0.72em]">Beyond Price per Tonne</span>
      </span>
    );
  }

  if (slug === "brazil-hot-rolled-stainless-steel-anti-dumping") {
    return (
      <span className="block text-[min(1em,6.2vw)] leading-[0.95]">
        <span className="block">Brazil’s Anti-Dumping</span>
        <span className="mt-[0.18em] block text-[0.78em]">Duties on Hot-Rolled</span>
        <span className="mt-[0.18em] block text-[0.72em]">Stainless Steel: Will Supply</span>
        <span className="mt-[0.18em] block text-[0.72em]">Tighten and Prices Rise?</span>
      </span>
    );
  }

  if (slug === "8k-vs-10k-vs-12k-mirror-stainless-steel") {
    return (
      <span className="block text-[min(1em,calc(7.4vw_-_3.75px))]">
        <span className="block">8K vs. 10K vs. 12K</span>
        <span className="mt-2 block text-[0.78em]">Mirror Stainless Steel</span>
        <span className="mt-2 block text-[0.72em]">When Is It Worth Paying More?</span>
      </span>
    );
  }

  if (slug === "choose-stainless-steel-supplier-china") {
    return (
      <>
        <span className="block text-[0.65em] leading-[0.95] sm:text-[1em]">How to Choose a</span>
        <span className="mt-2 block text-[0.52em] leading-[0.95] sm:text-[0.78em]">Stainless Steel Supplier</span>
        <span className="mt-2 block text-[0.48em] leading-[0.95] sm:text-[0.72em]">in China: Mills, Traders,</span>
        <span className="mt-2 block text-[0.48em] leading-[0.95] sm:text-[0.72em]">or Service Centers?</span>
      </>
    );
  }

  if (slug === "stainless-steel-finish-variation-between-batches") {
    return (
      <>
        <span className="block">Why Stainless Steel Sheets</span>
        <span className="mt-2 block text-[0.78em]">Look Different</span>
        <span className="mt-2 block text-[0.72em]">Between Batches</span>
      </>
    );
  }

  if (slug === "stainless-steel-protective-film-selection-guide") {
    return (
      <>
        <span className="block">Protective Film</span>
        <span className="mt-2 block text-[0.78em]">
          for Stainless Steel
        </span>
        <span className="mt-2 block text-[0.72em]">
          A Buyer’s Guide
        </span>
      </>
    );
  }

  if (slug === "304-vs-316-stainless-steel") {
    return (
      <>
        <span className="block">304 vs 316 Stainless Steel</span>
        <span className="mt-2 block text-[0.78em]">
          Which Grade Should I Use?
        </span>
      </>
    );
  }

  if (slug === "201-vs-304-stainless-steel") {
    return (
      <>
        <span className="block">201 vs 304 Stainless Steel</span>
        <span className="mt-2 block text-[0.78em]">
          Can I Substitute One for the Other?
        </span>
      </>
    );
  }

  if (slug === "304-vs-316l-food-equipment-upgrade") {
    return (
      <>
        <span className="block">304 vs 316L</span>
        <span className="mt-2 block text-[0.78em]">
          for Food Equipment
        </span>
        <span className="mt-2 block text-[0.72em]">
          When Does the Upgrade Pay Off?
        </span>
      </>
    );
  }

  if (slug === "2b-vs-ba-surface-finish") {
    return (
      <>
        <span className="block">2B vs BA Stainless Steel Finish</span>
        <span className="mt-2 block text-[0.78em]">
          Which Mill Finish to Choose
        </span>
      </>
    );
  }

  if (slug === "no4-vs-hairline-finish") {
    return (
      <>
        <span className="block">No.4 or Hairline</span>
        <span className="mt-2 block text-[0.78em]">
          Which Brushed Finish Will Age Better?
        </span>
      </>
    );
  }

  if (slug === "what-is-cold-rolling-stainless-steel") {
    return (
      <>
        <span className="block">Cold-Rolled Stainless Steel</span>
        <span className="mt-2 block text-[0.78em]">
          What Buyers Should Specify
        </span>
        <span className="mt-2 block text-[0.78em]">
          Before Comparing Quotes
        </span>
      </>
    );
  }

  if (slug === "how-to-read-mill-test-certificate") {
    return (
      <>
        <span className="block">How to Read</span>
        <span className="mt-2 block text-[0.86em]">
          a Mill Test Certificate (MTC)
        </span>
        <span className="mt-2 block text-[0.72em]">
          Practical Release Guide
        </span>
      </>
    );
  }

  if (slug === "stainless-steel-samples-mtc-certificate-of-origin") {
    return (
      <>
        <span className="block">What Can You Really Check</span>
        <span className="mt-2 block text-[0.78em]">
          Before a Stainless Order?
        </span>
      </>
    );
  }

  if (slug === "food-grade-stainless-steel-certified-or-labeled") {
    return (
      <>
        <span className="block">Food-Grade Stainless Steel</span>
        <span className="mt-2 block text-[0.78em]">
          Certified, or Just Labeled?
        </span>
      </>
    );
  }

  return title;
}

export function getGuidePosterSlugFromHref(href: string) {
  return href.split("/").filter(Boolean).pop() || "";
}
