/**
 * index.ts — Cloudflare Worker Queue consumer entry point.
 */

import { handleGenerationJob, type GenerationJobPayload, type WorkerEnv } from "./generation-consumer.js";

export default {
  async queue(
    batch: MessageBatch<GenerationJobPayload>,
    env: WorkerEnv
  ): Promise<void> {
    for (const message of batch.messages) {
      try {
        await handleGenerationJob(message.body, env);
        message.ack();
      } catch (err) {
        console.error("[worker] Unhandled error processing message:", err);
        message.retry();
      }
    }
  },
} satisfies ExportedHandler<WorkerEnv, GenerationJobPayload>;
