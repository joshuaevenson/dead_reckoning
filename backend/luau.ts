// Run campaign scripts without exposing host objects or the filesystem.
import { Buffer } from "node:buffer";
import { LuaWorker } from "@luau-rs/luau/worker";

// Return untrusted values for the caller to validate before changing game state.
export async function runLuau(source: string): Promise<unknown[]> {
  if (Buffer.byteLength(source) > 64 * 1024) {
    throw new RangeError("Luau source exceeds 64 KiB");
  }

  const worker = new LuaWorker();
  try {
    // Keep the worker's memory, interrupt, output and result limits in force.
    const result = await worker.execute(source, {
      signal: AbortSignal.timeout(2_000),
    });
    if (!result.ok) {
      throw new Error(result.error?.message ?? "Luau execution failed", {
        cause: result.error,
      });
    }
    return result.values;
  } finally {
    worker.terminate();
  }
}
