/** this is the test agebnt file
 * Manual test script for the 10-slide Vertex AI Gemini pitch deck agent.
 *
 * Usage:
 *   npm run test:agent "A B2B SaaS for automated invoice reconciliation"
 *   npm run test:agent "hi"   ← should trigger input guardrail
 */
import "dotenv/config";

import {
  generatePitchDeck,
  PitchDeckGenerationError,
} from "../lib/agents/generate-pitch-deck";

const DEFAULT_IDEA =
  "A B2B SaaS that uses AI to automate invoice reconciliation for mid-size companies";

async function main() {
  const idea = process.argv.slice(2).join(" ") || DEFAULT_IDEA;

  console.log("=== Testing 10-Slide Vertex AI Gemini Pitch Deck Generator ===\n");
  console.log("Startup Idea:", idea, "\n");

  try {
    const deck = await generatePitchDeck(idea);

    console.log("✅ Success! Deck Title:", deck.deckTitle);
    console.log(`Total Slides: ${deck.slides.length}/10\n`);

    deck.slides.forEach((slide, idx) => {
      console.log(`Slide ${idx + 1}: [${slide.section ?? "Section"}] - ${slide.title}`);
      console.log(slide.content);
      console.log(`Image Prompt: ${slide.imagePrompt}`);
      console.log("-------------------------------------------------------------------");
    });
  } catch (error) {
    if (error instanceof PitchDeckGenerationError) {
      console.error("❌ Blocked by guardrail or generation check:", error.message);
      process.exit(1);
    }

    console.error("❌ Unexpected error:", error);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
