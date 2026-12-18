import { z } from "zod";

export const PITCH_DECK_SECTIONS = [
  "Problem",
  "Solution",
  "TAM/SAM/SOM",
  "Business Model",
  "Competition",
  "Go-To-Market",
  "Team",
  "Financials",
  "Traction",
  "Funding Ask",
] as const;

export type PitchDeckSection = (typeof PITCH_DECK_SECTIONS)[number];

export const SlideSchema = z.object({
  section: z.string().optional(),
  title: z.string().min(3, "Title too short").max(120, "Title too long"),
  content: z
    .string()
    .min(20, "Slide content must be at least 20 characters")
    .max(1500, "Slide content must not exceed 1500 characters"),
  imagePrompt: z
    .string()
    .min(10, "Image prompt must be at least 10 characters")
    .max(600, "Image prompt must not exceed 600 characters"),
});

export const PitchDeckSchema = z
  .object({
    deckTitle: z
      .string()
      .min(3, "Deck title must be at least 3 characters")
      .max(120, "Deck title must not exceed 120 characters"),
    slides: z
      .array(SlideSchema)
      .length(10, "A complete pitch deck must contain exactly 10 slides."),
  })
  .superRefine((data, ctx) => {
    if (data.slides.length !== 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Expected exactly 10 slides, received ${data.slides.length}.`,
        path: ["slides"],
      });
      return;
    }

    data.slides.forEach((slide, idx) => {
      const expected = PITCH_DECK_SECTIONS[idx];
      const sectionValue = (slide.section || "").trim().toLowerCase();
      const titleValue = slide.title.trim().toLowerCase();
      const expectedLower = expected.toLowerCase();

      const matches =
        sectionValue === expectedLower ||
        titleValue.includes(expectedLower) ||
        (expected === "TAM/SAM/SOM" &&
          (titleValue.includes("tam") ||
            titleValue.includes("market") ||
            sectionValue.includes("tam") ||
            sectionValue.includes("market"))) ||
        (expected === "Go-To-Market" &&
          (titleValue.includes("gtm") ||
            titleValue.includes("go to market") ||
            titleValue.includes("go-to-market") ||
            sectionValue.includes("gtm"))) ||
        (expected === "Funding Ask" &&
          (titleValue.includes("ask") ||
            titleValue.includes("funding") ||
            sectionValue.includes("ask") ||
            sectionValue.includes("funding")));

      if (!matches && slide.section && slide.section.trim().length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Slide ${idx + 1} must represent section "${expected}", but received section "${slide.section}" (title: "${slide.title}")`,
          path: ["slides", idx, "section"],
        });
      }
    });
  });

export type Slide = z.infer<typeof SlideSchema>;
export type PitchDeck = z.infer<typeof PitchDeckSchema>;