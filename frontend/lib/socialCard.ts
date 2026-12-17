/** The site-wide social preview card served by app/opengraph-image.tsx. */
export const SOCIAL_CARD_ALT =
  "Blotto Arena: a Colonel Blotto AI strategy arena with 5 citadels and 100 troops";
export const SOCIAL_CARD_SIZE = { width: 1200, height: 630 };

/**
 * For pages that set their own `openGraph`/`twitter` metadata: Next replaces the parent's object
 * instead of merging it, so those pages must list the card explicitly or lose og:image.
 */
export const SOCIAL_CARD_IMAGE = {
  url: "/opengraph-image",
  type: "image/png",
  alt: SOCIAL_CARD_ALT,
  ...SOCIAL_CARD_SIZE,
};
