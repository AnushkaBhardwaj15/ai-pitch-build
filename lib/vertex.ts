import { VertexAI } from "@google-cloud/vertexai";

let vertexAIInstance: VertexAI | null = null;

export interface GcpConfig {
  project: string;
  location: string;
  model: string;
}

/**
 * Retrieve GCP configuration from environment variables without hardcoding.
 */
export function getGcpConfig(): GcpConfig {
  const project =
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCP_PROJECT_ID ||
    process.env.GCLOUD_PROJECT;

  const location =
    process.env.GOOGLE_CLOUD_LOCATION ||
    process.env.GCP_LOCATION ||
    "us-central1";

  const model = process.env.GEMINI_MODEL || "gemini-1.5-flash";

  if (!project) {
    throw new Error(
      "GCP Project ID is not configured. Please set GOOGLE_CLOUD_PROJECT or GCP_PROJECT_ID in your environment or .env file."
    );
  }

  return { project, location, model };
}

/**
 * Singleton getter for the VertexAI client.
 * Uses Application Default Credentials (ADC) or GOOGLE_APPLICATION_CREDENTIALS automatically.
 */
export function getVertexAI(): VertexAI {
  const { project, location } = getGcpConfig();

  if (!vertexAIInstance) {
    vertexAIInstance = new VertexAI({ project, location });
  }

  return vertexAIInstance;
}
