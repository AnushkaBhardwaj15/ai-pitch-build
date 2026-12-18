import { z } from "zod";
import { HarmCategory, HarmBlockThreshold, SchemaType } from "@google-cloud/vertexai";
import { getVertexAI, getGcpConfig } from "@/lib/vertex";
import {
  PITCH_DECK_SECTIONS,
  type PitchDeck,
} from "@/lib/schemas/pitch-deck";

// ---------------------------------------------------------------------------
// INPUT GUARDRAIL — Deterministic validation (fast, zero AI overhead)
// ---------------------------------------------------------------------------

export interface GuardrailResult {
  isValid: boolean;
  reason?: string;
}

/**
 * Validates the startup project idea input deterministically.
 */
export function validateProjectIdeaInput(idea: string): GuardrailResult {
  const text = (idea || "").trim();
  if (text.length < 20) {
    return {
      isValid: false,
      reason: "Project idea must be at least 20 characters.",
    };
  }

  // Prevent simple spam/repetition
  const uniqueChars = new Set(text.toLowerCase()).size;
  if (uniqueChars < 5) {
    return {
      isValid: false,
      reason: "Project idea does not appear to contain meaningful content.",
    };
  }

  return { isValid: true };
}

// ---------------------------------------------------------------------------
// OUTPUT GUARDRAIL — Deterministic validation
// ---------------------------------------------------------------------------

const FORBIDDEN_PLACEHOLDERS_REGEX =
  /\b(tbd|to be determined|todo|lorem ipsum|\[insert.*?\]|\bxxx\b|coming soon|placeholder)\b/i;

/**
 * Deterministically checks the generated pitch deck for placeholders,
 * empty content, and slide count integrity before any external call.
 */
export function validatePitchDeckDeterministic(deck: PitchDeck): GuardrailResult {
  if (!deck.deckTitle || deck.deckTitle.trim().length < 3) {
    return {
      isValid: false,
      reason: "Deck title is missing or too short.",
    };
  }

  if (deck.slides.length !== 10) {
    return {
      isValid: false,
      reason: `Pitch deck must have exactly 10 slides, got ${deck.slides.length}.`,
    };
  }

  for (let i = 0; i < deck.slides.length; i++) {
    const slide = deck.slides[i];
    const expectedSection = PITCH_DECK_SECTIONS[i];

    if (!slide.title || slide.title.trim().length < 3) {
      return {
        isValid: false,
        reason: `Slide ${i + 1} (${expectedSection}) has an invalid title.`,
      };
    }

    if (!slide.content || slide.content.trim().length < 20) {
      return {
        isValid: false,
        reason: `Slide ${i + 1} (${expectedSection}) has insufficient content.`,
      };
    }

    if (!slide.imagePrompt || slide.imagePrompt.trim().length < 10) {
      return {
        isValid: false,
        reason: `Slide ${i + 1} (${expectedSection}) has an invalid image prompt.`,
      };
    }

    if (FORBIDDEN_PLACEHOLDERS_REGEX.test(slide.title) || FORBIDDEN_PLACEHOLDERS_REGEX.test(slide.content)) {
      return {
        isValid: false,
        reason: `Slide ${i + 1} (${expectedSection}) contains forbidden placeholder text.`,
      };
    }
  }

  return { isValid: true };
}

// ---------------------------------------------------------------------------
// OUTPUT GUARDRAIL — Semantic evaluation using Gemini on Vertex AI
// ---------------------------------------------------------------------------

const QualityEvaluationSchema = z.object({
  isValid: z.boolean(),
  reason: z.string().optional(),
});

/**
 * Performs semantic quality checking using Gemini on Vertex AI.
 * Verifies business coherence and absence of off-topic or abusive content.
 */
export async function evaluatePitchDeckQualityWithGemini(
  deck: PitchDeck
): Promise<GuardrailResult> {
  const vertexAI = getVertexAI();
  const { model } = getGcpConfig();

  const generativeModel = vertexAI.getGenerativeModel({
    model,
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.1,
      responseSchema: {
        type: SchemaType.OBJECT,
        properties: {
          isValid: {
            type: SchemaType.BOOLEAN,
            description: "True if the pitch deck meets professional investor standards, false otherwise",
          },
          reason: {
            type: SchemaType.STRING,
            description: "Explanation if isValid is false",
          },
        },
        required: ["isValid"],
      },
    },
    safetySettings: [
      {
        category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
        threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
      },
      {
        category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
        threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
      },
      {
        category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
        threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
      },
      {
        category: HarmCategory.HARM_CATEGORY_HARASSMENT,
        threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
      },
    ],
  });

  const evaluationPrompt = `You are a venture capital analyst reviewing a generated 10-slide startup pitch deck.

Review the following pitch deck JSON:
${JSON.stringify(deck, null, 2)}

Return isValid: false if ANY of the following apply:
- The content is gibberish, spam, or abusive.
- The deck completely fails to address the 10 canonical startup pitch sections (Problem, Solution, TAM/SAM/SOM, Business Model, Competition, Go-To-Market, Team, Financials, Traction, Funding Ask).
- The bullet points are empty or meaningless placeholder text.

Otherwise, return isValid: true. If invalid, state the reason.`;

  try {
    const result = await generativeModel.generateContent({
      contents: [{ role: "user", parts: [{ text: evaluationPrompt }] }],
    });

    const response = await result.response;
    const text = response.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      return { isValid: true }; // Fallback to deterministic check if evaluation response was empty
    }

    const parsed = QualityEvaluationSchema.parse(JSON.parse(text));
    return {
      isValid: parsed.isValid,
      reason: parsed.isValid ? undefined : parsed.reason ?? "Deck failed semantic quality checks.",
    };
  } catch (error) {
    // If semantic evaluation times out or encounters network issue, do not block generation if deterministic check passed
    console.warn("Semantic guardrail check skipped due to error:", error);
    return { isValid: true };
  }
}