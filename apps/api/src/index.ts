import { OpenAPIHono } from "@hono/zod-openapi";
import {
  UserSchema,
  PhotoSchema,
  GenerationRequestSchema,
  GenerationResultSchema,
  SubscriptionSchema,
  EntitlementSchema,
} from "@inkstudio/contracts";

const app = new OpenAPIHono();

// Register schemas as OpenAPI components
app.openAPIRegistry.register("User", UserSchema);
app.openAPIRegistry.register("Photo", PhotoSchema);
app.openAPIRegistry.register("GenerationRequest", GenerationRequestSchema);
app.openAPIRegistry.register("GenerationResult", GenerationResultSchema);
app.openAPIRegistry.register("Subscription", SubscriptionSchema);
app.openAPIRegistry.register("Entitlement", EntitlementSchema);

// Health check endpoint
app.get("/health", (c) => {
  return c.json({ status: "ok", version: "0.1.0" });
});

// Expose OpenAPI spec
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

export default app;
