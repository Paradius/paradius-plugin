import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

import type { ModelKey } from "./cost-calc.js";
import { DEFAULT_MODEL_PRICES } from "./cost-calc.js";

const PriceTriple = z.object({
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
  cacheRead: z.number().nonnegative(),
});

export const CostConfigSchema = z.object({
  human_hours_per_subtask: z.number().positive().default(1.5),
  human_rate_usd_per_hour: z.number().positive().default(80),
  model_prices: z.record(z.string(), PriceTriple).optional(),
});

export type CostConfig = z.infer<typeof CostConfigSchema>;

export const DEFAULT_COST_CONFIG: CostConfig = {
  human_hours_per_subtask: 1.5,
  human_rate_usd_per_hour: 80,
};

export async function readCostConfig(cwd: string): Promise<CostConfig> {
  try {
    const raw = await readFile(join(cwd, ".paradius-cost-config.json"), "utf8");
    const parsed = CostConfigSchema.parse(JSON.parse(raw));
    return { ...DEFAULT_COST_CONFIG, ...parsed };
  } catch {
    return DEFAULT_COST_CONFIG;
  }
}

export function modelPricesForCalc(
  config: CostConfig,
): Record<ModelKey, { input: number; output: number; cacheRead: number }> {
  const base = { ...DEFAULT_MODEL_PRICES };
  if (config.model_prices) {
    for (const [k, v] of Object.entries(config.model_prices)) {
      const key = k.toUpperCase() as ModelKey;
      if (key in base) {
        base[key] = { input: v.input, output: v.output, cacheRead: v.cacheRead };
      }
    }
  }
  return base;
}
