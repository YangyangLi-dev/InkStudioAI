import { OpenAPIHono } from "@hono/zod-openapi";
import {
  UserSchema,
  PhotoSchema,
  GenerationRequestSchema,
  GenerationResultSchema,
  SubscriptionSchema,
  EntitlementSchema,
} from "@inkstudio/contracts";
import type { AppEnv } from "./types";
import { authMiddleware } from "./middleware/auth";
import { corsMiddleware } from "./middleware/cors";
import { errorHandler } from "./middleware/error";
import { loggerMiddleware } from "./middleware/logger";
import healthRoute from "./routes/health";
import photosRoute from "./routes/photos";
import generationsRoute from "./routes/generations";
import billingRoute, { webhookHandler } from "./routes/billing";
import meRoute from "./routes/me";
import libraryRoute from "./routes/library";

const app = new OpenAPIHono<AppEnv>();

// Register schemas as OpenAPI components
app.openAPIRegistry.register("User", UserSchema);
app.openAPIRegistry.register("Photo", PhotoSchema);
app.openAPIRegistry.register("GenerationRequest", GenerationRequestSchema);
app.openAPIRegistry.register("GenerationResult", GenerationResultSchema);
app.openAPIRegistry.register("Subscription", SubscriptionSchema);
app.openAPIRegistry.register("Entitlement", EntitlementSchema);

// Global error handler — catches all thrown errors from routes/middleware
app.onError(errorHandler);

// Global middleware (order matters)
app.use("*", loggerMiddleware);
app.use("*", corsMiddleware);

// Public routes
app.route("/health", healthRoute);

// OpenAPI spec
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

// Public webhook endpoint (Stripe signature verification, no JWT)
app.post("/v1/billing/webhook", webhookHandler);
app.post("/api/billing/webhook", webhookHandler);

// Protected routes — auth required
app.use("/api/*", authMiddleware);
app.route("/api/photos", photosRoute);
app.route("/api/generations", generationsRoute);
app.route("/api/billing", billingRoute);
app.route("/api/me", meRoute);

// v1 routes — same auth guard, versioned prefix
app.use("/v1/*", authMiddleware);
app.route("/v1/photos", photosRoute);
app.route("/v1/generations", generationsRoute);
app.route("/v1/billing", billingRoute);
app.route("/v1/library", libraryRoute);
app.route("/v1/me", meRoute);

export default app;
