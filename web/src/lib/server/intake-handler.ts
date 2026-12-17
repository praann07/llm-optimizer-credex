import { z } from "zod";
import { isIP } from "node:net";
import { modelCatalog } from "@/lib/catalog/catalog";
import { intakeDraftSchema } from "@/lib/domain/intake";
import {
  GEMINI_MODEL_ID,
  GeminiIntakeError,
  generateGeminiIntake,
  type GeminiIntakeResult,
} from "@/lib/server/google-gemini";
import {
  consumeIntakeRateLimit,
  hashIntakeSubject,
  IntakeGuardUnavailableError,
  reserveIntakeSpend,
  settleIntakeSpend,
  type IntakeDatabaseConfig,
} from "@/lib/server/supabase-intake-guard";

const MAX_DESCRIPTION_LENGTH = 2_000;
const MAX_REQUEST_BYTES = 16_384;
const MAX_RESERVED_SPEND_USD = 0.02;

const intakeRequestSchema = z.strictObject({
  description: z.string().trim().min(1).max(MAX_DESCRIPTION_LENGTH),
});

type IntakeHandlerDependencies = {
  env?: Readonly<Record<string, string | undefined>>;
  fetcher?: typeof fetch;
  provider?: (
    description: string,
    apiKey: string,
    fetcher: typeof fetch,
  ) => Promise<GeminiIntakeResult>;
};

function jsonResponse(
  status: number,
  payload: Record<string, unknown>,
): Response {
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function readBoundedBody(
  request: Request,
): Promise<{ tooLarge: boolean; text: string }> {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return { tooLarge: true, text: "" };
  }
  if (!request.body) {
    return { tooLarge: false, text: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BYTES) {
        void reader.cancel();
        return { tooLarge: true, text: "" };
      }
      chunks.push(value);
    }
  } catch {
    return { tooLarge: false, text: "" };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { tooLarge: false, text: new TextDecoder().decode(bytes) };
}

function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim();
  const candidate = ip || request.headers.get("x-real-ip")?.trim() || "";
  return isIP(candidate) ? candidate : null;
}

function calculateIntakeCostUsd(
  inputTokens: number,
  outputTokens: number,
): number {
  const model = modelCatalog.providers
    .find((provider) => provider.id === "google")
    ?.models.find((candidate) => candidate.id === GEMINI_MODEL_ID);
  const price = model?.priceTiers.find(
    (tier) =>
      inputTokens >= tier.minInputTokens &&
      (tier.maxInputTokens === null || inputTokens <= tier.maxInputTokens),
  );
  if (!price) {
    throw new IntakeGuardUnavailableError();
  }

  const rawCost =
    (inputTokens * price.inputUsdPerMillion +
      outputTokens * price.outputUsdPerMillion) /
    1_000_000;
  if (!Number.isFinite(rawCost) || rawCost < 0) {
    throw new IntakeGuardUnavailableError();
  }
  return Math.ceil(rawCost * 1_000_000) / 1_000_000;
}

export function createIntakePostHandler(
  dependencies: IntakeHandlerDependencies = {},
): (request: Request) => Promise<Response> {
  const env = dependencies.env ?? process.env;
  const fetcher = dependencies.fetcher ?? fetch;
  const provider = dependencies.provider ?? generateGeminiIntake;

  return async (request: Request) => {
    const apiKey = env.GOOGLE_AI_STUDIO_API_KEY?.trim();
    const databaseUrl = env.SUPABASE_URL?.trim();
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!apiKey) {
      return jsonResponse(503, { code: "AI_DISABLED" });
    }
    if (!databaseUrl || !serviceRoleKey) {
      return jsonResponse(503, { code: "INTAKE_UNAVAILABLE" });
    }

    const body = await readBoundedBody(request);
    if (body.tooLarge) {
      return jsonResponse(413, { code: "INVALID_INPUT" });
    }

    let rawInput: unknown;
    try {
      rawInput = JSON.parse(body.text);
    } catch {
      return jsonResponse(400, { code: "INVALID_INPUT" });
    }
    const input = intakeRequestSchema.safeParse(rawInput);
    if (!input.success) {
      return jsonResponse(400, { code: "INVALID_INPUT" });
    }

    const ipAddress = getClientIp(request);
    if (!ipAddress) {
      return jsonResponse(503, { code: "INTAKE_UNAVAILABLE" });
    }

    const database: IntakeDatabaseConfig = {
      url: databaseUrl,
      serviceRoleKey,
    };
    const subjectHash = hashIntakeSubject(ipAddress, serviceRoleKey);

    try {
      const allowed = await consumeIntakeRateLimit(
        database,
        subjectHash,
        fetcher,
      );
      if (!allowed) {
        return jsonResponse(429, { code: "RATE_LIMITED" });
      }

      const reservationId = await reserveIntakeSpend(
        database,
        MAX_RESERVED_SPEND_USD,
        fetcher,
      );
      if (!reservationId) {
        return jsonResponse(429, { code: "DAILY_CAP_REACHED" });
      }

      let generated: GeminiIntakeResult;
      try {
        generated = await provider(input.data.description, apiKey, fetcher);
      } catch (error) {
        if (error instanceof GeminiIntakeError) {
          return error.kind === "timeout"
            ? jsonResponse(504, { code: "PROVIDER_TIMEOUT" })
            : jsonResponse(502, { code: "PROVIDER_ERROR" });
        }
        throw error;
      }

      let output: unknown;
      try {
        output = JSON.parse(generated.text);
      } catch {
        output = null;
      }
      const parsedOutput = intakeDraftSchema.safeParse(output);
      const actualSpendUsd = calculateIntakeCostUsd(
        generated.inputTokens,
        generated.outputTokens,
      );
      const settled = await settleIntakeSpend(
        database,
        reservationId,
        actualSpendUsd,
        fetcher,
      );
      if (!settled) {
        return jsonResponse(503, { code: "INTAKE_UNAVAILABLE" });
      }
      if (!parsedOutput.success) {
        return jsonResponse(502, { code: "PROVIDER_ERROR" });
      }

      return jsonResponse(200, { draft: parsedOutput.data });
    } catch (error) {
      if (error instanceof IntakeGuardUnavailableError) {
        return jsonResponse(503, { code: "INTAKE_UNAVAILABLE" });
      }
      throw error;
    }
  };
}
