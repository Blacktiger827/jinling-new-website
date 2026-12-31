import Image from "next/image";
import type { Metadata } from "next";
import { ContactPanel } from "@/components/inquiry/InquiryForm";

const PHONE_DISPLAY = "+86-757-81637153";
const PHONE_HREF = "tel:+8675781637153";
const ADDRESS =
  "Rooms 301-302, Block 1, Wenhuahui, No. 223 Wenhua North Road, Chancheng District, Foshan, Guangdong, China";
const MAPS_HREF = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ADDRESS)}`;

const teamGalleryImages = [
  {
    src: "/images/contact/team-gallery-00.jpg",
    alt: "Jinling Metals Foshan team meeting for stainless steel buyer support and project discussion",
    className: "col-span-4 row-span-2",
  },
  {
    src: "/images/contact/team-gallery-01.jpg",
    alt: "Jinling Metals Foshan stainless steel team planning 2026 customer support",
    className: "col-span-4 row-span-2",
  },
  {
    src: "/images/contact/team-gallery-02.jpg",
    alt: "Jinling Metals team meeting for stainless steel export support",
    className: "col-span-2 row-span-1",
  },
  {
    src: "/images/contact/team-gallery-04.jpg",
    alt: "Jinling Metals team culture and office communication in Foshan",
    className: "col-span-2 row-span-1",
  },
  {
    src: "/images/contact/team-gallery-03.jpg",
    alt: "Jinling Metals team group photo at Foshan office",
    className: "col-span-3 row-span-1",
  },
  {
    src: "/images/contact/team-gallery-06.jpg",
    alt: "Jinling Metals staff reviewing stainless steel inquiry notes",
    className: "col-span-3 row-span-1",
  },
  {
    src: "/images/contact/team-gallery-07.jpg",
    alt: "Jinling Metals team celebration and customer service culture",
    className: "col-span-2 row-span-1",
  },
  {
    src: "/images/contact/team-gallery-08.jpg",
    alt: "Jinling Metals export support team during company activity",
    className: "col-span-2 row-span-1",
  },
  {
    src: "/images/contact/team-gallery-09.png",
    alt: "Jinling Metals customer feedback and supplier evaluation proof",
    className: "col-span-2 row-span-1",
  },
] as const;

function ContactTeamSlideshow() {
  return (
    <div className="relative overflow-hidden border border-[#d9cbb8] bg-white shadow-[0_22px_58px_rgba(13,20,27,0.12)]">
      <style>{`
        .contact-team-slide { opacity: 0; pointer-events: none; transform: scale(1.015); }
        .contact-team-control-set { display: none; }
        #contact-team-slide-0:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-0,
        #contact-team-slide-1:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-1,
        #contact-team-slide-2:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-2,
        #contact-team-slide-3:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-3,
        #contact-team-slide-4:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-4,
        #contact-team-slide-5:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-5,
        #contact-team-slide-6:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-6,
        #contact-team-slide-7:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-7,
        #contact-team-slide-8:checked ~ .contact-team-viewport .contact-team-slides .contact-team-slide-8 { opacity: 1; pointer-events: auto; transform: scale(1); }
        #contact-team-slide-0:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-0,
        #contact-team-slide-1:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-1,
        #contact-team-slide-2:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-2,
        #contact-team-slide-3:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-3,
        #contact-team-slide-4:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-4,
        #contact-team-slide-5:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-5,
        #contact-team-slide-6:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-6,
        #contact-team-slide-7:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-7,
        #contact-team-slide-8:checked ~ .contact-team-viewport .contact-team-controls .contact-team-control-set-8 { display: flex; }
        #contact-team-slide-0:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-0"],
        #contact-team-slide-1:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-1"],
        #contact-team-slide-2:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-2"],
        #contact-team-slide-3:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-3"],
        #contact-team-slide-4:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-4"],
        #contact-team-slide-5:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-5"],
        #contact-team-slide-6:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-6"],
        #contact-team-slide-7:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-7"],
        #contact-team-slide-8:checked ~ .contact-team-footer .contact-team-dots label[for="contact-team-slide-8"] { width: 1.25rem; background: #f6d044; }
      `}</style>
      {teamGalleryImages.map((photo, index) => (
        <input
          key={`contact-team-input-${photo.src}`}
          id={`contact-team-slide-${index}`}
          type="radio"
          name="contact-team-slideshow"
          className="sr-only"
          defaultChecked={index === 0}
        />
      ))}

      <div className="contact-team-viewport relative aspect-[16/10] bg-[#071018]">
        <div className="contact-team-slides absolute inset-0">
          {teamGalleryImages.map((photo, index) => (
            <div
              key={photo.src}
              className={`contact-team-slide contact-team-slide-${index} absolute inset-0 transition duration-500`}
            >
              <Image
                src={photo.src}
                alt={photo.alt}
                fill
                className="object-cover object-center"
                sizes="(min-width: 1024px) 58vw, 100vw"
              />
              <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(0deg,rgba(7,16,24,0.78),rgba(7,16,24,0))] px-5 pb-5 pt-16">
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.16em] text-[#f6d044]">
                  Jinling Metals Team
                </p>
                <p className="mt-1 text-sm font-semibold leading-5 text-white/92">
                  Foshan stainless steel support for RFQ, samples, documents,
                  packing, and export communication.
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="contact-team-controls absolute inset-y-0 left-0 right-0 z-10 flex items-center justify-between px-3" aria-label="Jinling Metals team photo slideshow controls">
          {teamGalleryImages.map((photo, index) => {
            const previous = (index - 1 + teamGalleryImages.length) % teamGalleryImages.length;
            const next = (index + 1) % teamGalleryImages.length;
            return (
              <div
                key={`contact-team-controls-${photo.src}`}
                className={`contact-team-control-set contact-team-control-set-${index} w-full items-center justify-between`}
              >
                <label
                  htmlFor={`contact-team-slide-${previous}`}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center bg-[#071018]/80 text-xl font-semibold leading-none text-[#f6d044] transition hover:bg-[#071018]"
                  aria-label="Previous Jinling Metals team photo"
                >
                  {"<"}
                </label>
                <label
                  htmlFor={`contact-team-slide-${next}`}
                  className="flex h-10 w-10 cursor-pointer items-center justify-center bg-[#071018]/80 text-xl font-semibold leading-none text-[#f6d044] transition hover:bg-[#071018]"
                  aria-label="Next Jinling Metals team photo"
                >
                  {">"}
                </label>
              </div>
            );
          })}
        </div>
      </div>

      <div className="contact-team-footer flex items-center justify-between border-t border-[#e2d5c3] bg-[#fffaf1] px-5 py-3">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-[#111820]">
          Team support
        </p>
        <div className="contact-team-dots flex gap-1.5">
          {teamGalleryImages.map((photo, index) => (
            <label
              key={`contact-team-dot-${photo.src}`}
              htmlFor={`contact-team-slide-${index}`}
              className="h-1.5 w-1.5 cursor-pointer bg-[#c8bba8] transition-all"
              aria-label={`Show Jinling Metals team photo ${index + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export const metadata: Metadata = {
  title: "Contact Jinling Metals | Stainless Steel Supplier in Foshan",
  description:
    "Contact Jinling Metals for stainless steel coil, sheet, plate, tube, pipe, bar, surface finish, packing, document, and export inquiry support from Foshan, China.",
  alternates: {
    canonical: "/contact",
  },
};

export default function ContactPage() {
  return (
    <div className="bg-cream-200">
      <section className="relative isolate overflow-hidden bg-[#0d141b] px-4 py-10 text-white sm:px-6 lg:min-h-[50vh] lg:px-8 lg:py-12">
        <div className="absolute inset-0">
          <Image
            src="/images/contact/contact-hero-glass-stairs.jpg"
            alt=""
            fill
            className="object-cover object-center opacity-[0.96] brightness-[0.9] contrast-[1.04]"
            priority
            sizes="100vw"
          />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(13,20,27,0.78)_0%,rgba(13,20,27,0.56)_42%,rgba(13,20,27,0.2)_100%)]" />
        </div>
        <div className="absolute inset-x-0 top-0 h-px bg-[#f6d044]/45" aria-hidden="true" />
        <div
          className="absolute inset-0 bg-[linear-gradient(135deg,rgba(255,255,255,0.06)_0,rgba(255,255,255,0)_32%),linear-gradient(90deg,rgba(246,208,68,0.08)_0,rgba(246,208,68,0)_30%)]"
          aria-hidden="true"
        />

        <div className="relative mx-auto flex min-h-[calc(50vh-6rem)] w-full max-w-7xl flex-col items-start justify-center px-4 text-left sm:px-6 lg:px-8">
          <div className="mx-auto max-w-4xl">
            <p className="inline-flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#f6d044]">
              Contact Jinling Metals
              <span className="h-px w-10 bg-[#f6d044]/70" aria-hidden="true" />
            </p>
            <h1 className="mt-6 max-w-[66rem] text-[2.4rem] font-semibold leading-[1.04] text-white sm:text-[3.3rem] lg:text-[4.26rem]">
              Jinling Metals Is Ready to Support Your Next Step
            </h1>
            <p className="mt-6 max-w-[54rem] text-[1.1rem] leading-8 text-white/82 sm:text-[1.2rem]">
              From stainless steel RFQs to grade, finish, sample, document,
              packing, and shipment questions, the Jinling Metals team in
              Foshan stays close to your next step. Share what you have, and we
              will help turn it into a clearer material, processing, and
              export-ready basis.
            </p>
          </div>
        </div>
      </section>

      <ContactPanel phone={PHONE_DISPLAY} tel={PHONE_HREF} address={ADDRESS} maps={MAPS_HREF} />

      <section className="bg-[#f6f0e5] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="mx-auto max-w-4xl">
            <p className="text-[0.78rem] font-semibold uppercase tracking-[0.24em] text-[#b99418]">
              Team Support
            </p>
            <h2 className="mt-5 text-[1.9rem] font-semibold leading-[1.08] text-[#111820] sm:text-[2.35rem] lg:text-[2.85rem]">
              Your Trusted Stainless Steel Support Team
            </h2>
            <p className="mt-5 max-w-[54rem] text-sm leading-7 text-[#53606b] sm:text-[0.98rem]">
              Jinling Metals supports stainless steel buyers from Foshan with
              RFQ review, grade and finish advice, sample coordination,
              document checking, packing notes, and export communication.
            </p>
        </div>

        <div className="mx-auto mt-9 max-w-4xl">
          <ContactTeamSlideshow />
        </div>
      </section>

    </div>
  );
}
