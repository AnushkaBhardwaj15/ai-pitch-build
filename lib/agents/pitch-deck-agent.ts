import {
  HarmCategory,
  HarmBlockThreshold,
  SchemaType,
} from "@google-cloud/vertexai";
import { getVertexAI, getGcpConfig } from "@/lib/vertex";
import {
  PitchDeckSchema,
  type PitchDeck,
  PITCH_DECK_SECTIONS,
} from "@/lib/schemas/pitch-deck";

export interface GeneratePitchDeckAgentOptions {
  /**
   * Optional reference material (e.g., extracted from reference pitch-deck PDFs
   * in future retrieval pipeline) used for structural and contextual grounding.
   */
  referenceContext?: string;
  temperature?: number;
}

const SYSTEM_INSTRUCTIONS = `You are an elite Silicon Valley venture capital pitch consultant and startup strategist.
Your task is to transform a startup/project idea into an investor-grade 10-slide pitch deck.

You must generate EXACTLY 10 slides in this strict canonical order:
1. Problem — The acute pain point customers face today and why existing alternatives fail.
2. Solution — Clear value proposition, core product innovation, and unfair advantage.
3. TAM/SAM/SOM — Market sizing breakdown (Total Addressable Market, Serviceable Addressable Market, Serviceable Obtainable Market with realistic figures).
4. Business Model — Monetization streams, pricing model, unit economics, and customer lifetime value.
5. Competition — Direct and indirect competitors, competitive matrix, and defensible moats.
6. Go-To-Market — Customer acquisition strategy, primary sales channels (inbound, outbound, PLG), and distribution flywheel.
7. Team — Key founder roles, domain expertise, complementary superpowers, and pedigree.
8. Financials — 3-year financial projections, revenue growth, gross margins, and break-even path.
9. Traction — Milestones achieved to date, pilot customer interest, LOIs, key metrics, or launch velocity.
10. Funding Ask — Capital target amount, planned use of funds breakdown, and target milestones/runway unlocked.

Formatting rules for each slide:
- section: Must match the canonical section name exactly (${PITCH_DECK_SECTIONS.join(", ")}).
- title: A sharp, compelling, investor-ready slide title (3 to 12 words).
- content: 3–4 concise, impactful bullet points, each strictly beginning with "• ".
- imagePrompt: A clear, modern, minimalist visual composition description for generating a slide illustration. Describe objects, diagrams, abstract metaphors, and clean color schemes. NEVER include words, typography, or text inside the image description.
- Investor-ready tone: Clear, quantitative, confident, and free of vague buzzwords.
- NEVER use placeholder filler like "TBD", "[insert here]", "coming soon", or "lorem ipsum".`;

/**
 * Executes the 10-slide pitch deck generation using Gemini on Vertex AI.
 */
export async function runPitchDeckGemini(
  idea: string,
  options?: GeneratePitchDeckAgentOptions
): Promise<PitchDeck> {
  const vertexAI = getVertexAI();
  const { model } = getGcpConfig();

  const generativeModel = vertexAI.getGenerativeModel({
    model,
    generationConfig: {
      responseMimeType: "application/json",
      temperature: options?.temperature ?? 0.4,
      responseSchema: {
        type: SchemaType.OBJECT,
        properties: {
          deckTitle: {
            type: SchemaType.STRING,
            description: "Catchy, professional title for the pitch deck",
          },
          slides: {
            type: SchemaType.ARRAY,
            description: "Strictly 10 slides matching the canonical pitch deck sections in order",
            items: {
              type: SchemaType.OBJECT,
              properties: {
                section: {
                  type: SchemaType.STRING,
                  description: "Canonical section name",
                },
                title: {
                  type: SchemaType.STRING,
                  description: "Slide headline title",
                },
                content: {
                  type: SchemaType.STRING,
                  description: "3-4 bullet points, each starting with '• '",
                },
                imagePrompt: {
                  type: SchemaType.STRING,
                  description: "Visual prompt for minimalist slide graphic (no text in image)",
                },
              },
              required: ["section", "title", "content", "imagePrompt"],
            },
          },
        },
        required: ["deckTitle", "slides"],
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
    systemInstruction: SYSTEM_INSTRUCTIONS,
  });

  // Build the prompt, appending reference context if supplied by future retrieval pipeline
  let promptText = `Startup Project Idea:
${idea.trim()}

Generate the full 10-slide pitch deck matching the exact section order and formatting constraints.`;

  if (options?.referenceContext) {
    promptText += `\n\nReference Material Grounding (use this structural and contextual reference to inform terminology, framing, and depth):
${options.referenceContext.trim()}`;
  }

  const result = await generativeModel.generateContent({
    contents: [{ role: "user", parts: [{ text: promptText }] }],
  });

  const response = await result.response;

  // Check safety block
  if (response.promptFeedback?.blockReason) {
    throw new Error(
      `Generation was blocked by Google Cloud Vertex AI safety filters: ${response.promptFeedback.blockReason}`
    );
  }

  const candidate = response.candidates?.[0];
  if (!candidate || !candidate.content?.parts?.[0]?.text) {
    throw new Error("Gemini on Vertex AI did not return a valid candidate response.");
  }

  const responseText = candidate.content.parts[0].text;
  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(responseText);
  } catch (err) {
    throw new Error(`Failed to parse Gemini response as JSON: ${(err as Error).message}`);
  }

  return PitchDeckSchema.parse(parsedJson);
}
