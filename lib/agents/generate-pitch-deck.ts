import {
  validateProjectIdeaInput,
  validatePitchDeckDeterministic,
  evaluatePitchDeckQualityWithGemini,
} from "@/lib/agents/guardrails";
import {
  runPitchDeckGemini,
  type GeneratePitchDeckAgentOptions,
} from "@/lib/agents/pitch-deck-agent";
import { type PitchDeck } from "@/lib/schemas/pitch-deck";

/**
 * Dedicated error for guardrail or generation rejections.
 * Inngest catches this and records the message on the Deck record.
 */
export class PitchDeckGenerationError extends Error {
  readonly reason?: string;

  constructor(message: string, reason?: string) {
    super(message);
    this.name = "PitchDeckGenerationError";
    this.reason = reason;
  }
}

export interface GeneratePitchDeckOptions extends GeneratePitchDeckAgentOptions {
  /** Enable semantic evaluation via Gemini in addition to deterministic guardrails */
  enableSemanticEvaluation?: boolean;
}

/**
 * Generate a complete 10-slide pitch deck from a project idea using Gemini on Vertex AI.
 *
 * Flow:
 * 1. Input Guardrail: Deterministically rejects ideas that are too short or empty.
 * 2. Vertex AI Gemini: Generates strictly 10 slides matching canonical order and schema.
 * 3. Deterministic Guardrail: Verifies structure, bullet points, and absence of placeholders.
 * 4. Semantic Guardrail (Optional): Performs VC quality check if requested.
 *
 * @param idea - The user's startup or project description
 * @param options - Optional reference context for grounding and configuration
 * @returns Validated 10-slide pitch deck
 */
export async function generatePitchDeck(
  idea: string,
  options?: GeneratePitchDeckOptions
): Promise<PitchDeck> {
  const trimmedIdea = idea.trim();

  // Step 1: Input guardrail check (deterministic, fast, zero AI cost)
  const inputCheck = validateProjectIdeaInput(trimmedIdea);
  if (!inputCheck.isValid) {
    throw new PitchDeckGenerationError(
      inputCheck.reason ?? "Project idea failed validation.",
      inputCheck.reason
    );
  }

  try {
    // Step 2: Generate 10 slides with Gemini on Vertex AI
    const pitchDeck = await runPitchDeckGemini(trimmedIdea, options);

    // Step 3: Output guardrail (deterministic integrity check)
    const deterministicCheck = validatePitchDeckDeterministic(pitchDeck);
    if (!deterministicCheck.isValid) {
      throw new PitchDeckGenerationError(
        deterministicCheck.reason ?? "Generated deck failed integrity checks.",
        deterministicCheck.reason
      );
    }

    // Step 4: Optional semantic evaluation with Gemini
    if (options?.enableSemanticEvaluation) {
      const semanticCheck = await evaluatePitchDeckQualityWithGemini(pitchDeck);
      if (!semanticCheck.isValid) {
        throw new PitchDeckGenerationError(
          semanticCheck.reason ?? "Generated deck failed quality review.",
          semanticCheck.reason
        );
      }
    }

    return pitchDeck;
  } catch (error) {
    if (error instanceof PitchDeckGenerationError) {
      throw error;
    }

    const message =
      error instanceof Error ? error.message : "Failed to generate pitch deck";
    throw new PitchDeckGenerationError(message, message);
  }
}