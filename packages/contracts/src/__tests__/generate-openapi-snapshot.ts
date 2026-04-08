/**
 * Script to generate the OpenAPI snapshot from the API app.
 * Run: npx tsx src/__tests__/generate-openapi-snapshot.ts
 */
import { OpenAPIHono } from "@hono/zod-openapi";
import {
  UserSchema,
  PhotoSchema,
  GenerationRequestSchema,
  GenerationResultSchema,
  SubscriptionSchema,
  EntitlementSchema,
} from "../index.js";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = new OpenAPIHono();

app.openAPIRegistry.register("User", UserSchema);
app.openAPIRegistry.register("Photo", PhotoSchema);
app.openAPIRegistry.register("GenerationRequest", GenerationRequestSchema);
app.openAPIRegistry.register("GenerationResult", GenerationResultSchema);
app.openAPIRegistry.register("Subscription", SubscriptionSchema);
app.openAPIRegistry.register("Entitlement", EntitlementSchema);

app.doc("/openapi.json", {
  openapi: "3.1.0",
  info: {
    title: "InkStudio API",
    version: "0.1.0",
    description: "The Tattoo Certainty Engine API",
  },
  servers: [
    {
      url: "https://api.inkstudio.ai",
      description: "Production",
    },
    {
      url: "http://localhost:8787",
      description: "Local development",
    },
  ],
});

const response = await app.request("/openapi.json");
const spec = await response.json();
const outputPath = resolve(__dirname, "openapi.snapshot.json");
writeFileSync(outputPath, JSON.stringify(spec, null, 2) + "\n");
console.log(`OpenAPI snapshot written to ${outputPath}`);
