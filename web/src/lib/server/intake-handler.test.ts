import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { modelCatalog } from "@/lib/catalog/catalog";
import { GeminiIntakeError } from "@/lib/server/google-gemini";
import { createIntakePostHandler } from "@/lib/server/intake-handler";

const environment = {
  GOOGLE_AI_STUDIO_API_KEY: "test-google-key",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
};
const reservationId = "00000000-0000-4000-8000-000000000001";
function getTestModelIds(): { providerId: string; modelId: string } {
  const provider = modelCatalog.providers.find(
    (candidate) => candidate.id === "openai",
  );
  const model = provider?.models.find(
    (candidate) => candidate.qualityTier !== null,
  );
  if (!provider || !model) {
    throw new Error("The test catalog must include a tiered OpenAI model.");
  }
  return { providerId: provider.id, modelId: model.id };
}
const { providerId, modelId } = getTestModelIds();

function validOutput() {
  return {
    lines: [
      {
        providerId,
        modelId,
        requestsPerMonth: 40_000,
        inputTokensPerRequest: 1_200,
        outputTokensPerRequest: 300,
        taskType: "chat",
        qualityRequirement: "good_enough",
        repeatedPrefixPercent: 25,
        batchEligiblePercent: 0,
        inferredFields: ["requestsPerMonth"],
      },
    ],
  };
}

function mockSupabase(
  rateAllowed: boolean,
  reservation: string | null,
  settlement = true,
) {
  const fetcher = vi.fn(
    async (input: URL | RequestInfo, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (init?.method !== "POST") {
      return new Response(null, { status: 405 });
    }
    if (path.endsWith("/consume_api_rate_limit")) {
      return Response.json(rateAllowed);
    }
    if (path.endsWith("/reserve_daily_llm_spend")) {
      return Response.json(reservation);
    }
    if (path.endsWith("/settle_daily_llm_spend")) {
      return Response.json(settlement);
    }
    return new Response(null, { status: 404 });
    },
  );
  return fetcher;
}

function makeRequest(value: unknown): Request {
  return new Request("https://meterline.test/api/intake", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "203.0.113.10",
    },
    body: JSON.stringify(value),
  });
}

describe("POST /api/intake handler", () => {
  it("validates output, reserves and settles spend, and returns no PII fields", async () => {
    const fetcher = mockSupabase(true, reservationId);
    const providerCall = vi.fn(async () => ({
      text: JSON.stringify(validOutput()),
      inputTokens: 123,
      outputTokens: 31,
    }));
    const handler = createIntakePostHandler({
      env: environment,
      fetcher,
      provider: providerCall,
    });

    const response = await handler(
      makeRequest({ description: "We run 40,000 chats with a long prompt." }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ draft: validOutput() });
    expect(body).not.toHaveProperty("email");
    expect(body).not.toHaveProperty("company");
    expect(providerCall).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      "https://project.supabase.co/rest/v1/rpc/consume_api_rate_limit",
      "https://project.supabase.co/rest/v1/rpc/reserve_daily_llm_spend",
      "https://project.supabase.co/rest/v1/rpc/settle_daily_llm_spend",
    ]);
    const rateLimitArgs = JSON.parse(
      String(fetcher.mock.calls[0][1]?.body),
    ) as Record<string, unknown>;
    expect(rateLimitArgs).toMatchObject({
      p_route: "intake",
      p_window_seconds: 600,
      p_limit: 5,
    });
    expect(rateLimitArgs.p_subject_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rateLimitArgs.p_subject_hash).not.toBe("203.0.113.10");
    const reservationArgs = JSON.parse(
      String(fetcher.mock.calls[1][1]?.body),
    ) as Record<string, unknown>;
    expect(reservationArgs.p_amount_usd).toBe(0.02);
  });

  it("rejects malformed or oversized input before contacting dependencies", async () => {
    const fetcher = mockSupabase(true, reservationId);
    const providerCall = vi.fn();
    const handler = createIntakePostHandler({
      env: environment,
      fetcher,
      provider: providerCall,
    });

    const garbageResponse = await handler(makeRequest("not an object"));
    const oversizedResponse = await handler(
      makeRequest({ description: "a".repeat(2_001) }),
    );

    expect(garbageResponse.status).toBe(400);
    expect(oversizedResponse.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
    expect(providerCall).not.toHaveBeenCalled();
  });

  it("keeps the manual path available when AI is unconfigured", async () => {
    const providerCall = vi.fn();
    const handler = createIntakePostHandler({
      env: {
        SUPABASE_URL: environment.SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY: environment.SUPABASE_SERVICE_ROLE_KEY,
      },
      provider: providerCall,
    });

    const response = await handler(makeRequest({ description: "workload" }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "AI_DISABLED" });
    expect(providerCall).not.toHaveBeenCalled();
  });

  it("stops at the atomic per-IP rate limit", async () => {
    const fetcher = mockSupabase(false, reservationId);
    const providerCall = vi.fn();
    const handler = createIntakePostHandler({
      env: environment,
      fetcher,
      provider: providerCall,
    });

    const response = await handler(makeRequest({ description: "workload" }));

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ code: "RATE_LIMITED" });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(providerCall).not.toHaveBeenCalled();
  });

  it("stops when the atomic daily budget reservation is denied", async () => {
    const fetcher = mockSupabase(true, null);
    const providerCall = vi.fn();
    const handler = createIntakePostHandler({
      env: environment,
      fetcher,
      provider: providerCall,
    });

    const response = await handler(makeRequest({ description: "workload" }));

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ code: "DAILY_CAP_REACHED" });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(providerCall).not.toHaveBeenCalled();
  });

  it("fails closed when the provider times out or returns unvalidated output", async () => {
    const timeoutHandler = createIntakePostHandler({
      env: environment,
      fetcher: mockSupabase(true, reservationId),
      provider: vi.fn(async () => {
        throw new GeminiIntakeError("timeout");
      }),
    });
    const timeoutResponse = await timeoutHandler(
      makeRequest({ description: "workload" }),
    );
    expect(timeoutResponse.status).toBe(504);
    expect(await timeoutResponse.json()).toEqual({
      code: "PROVIDER_TIMEOUT",
    });

    const fetcher = mockSupabase(true, reservationId);
    const malformedHandler = createIntakePostHandler({
      env: environment,
      fetcher,
      provider: vi.fn(async () => ({
        text: JSON.stringify({ ...validOutput(), email: "private@example.com" }),
        inputTokens: 123,
        outputTokens: 31,
      })),
    });
    const malformedResponse = await malformedHandler(
      makeRequest({ description: "workload" }),
    );
    expect(malformedResponse.status).toBe(502);
    expect(await malformedResponse.json()).toEqual({
      code: "PROVIDER_ERROR",
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("fails closed if the rate-limit service is unavailable", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("database down");
    });
    const providerCall = vi.fn();
    const handler = createIntakePostHandler({
      env: environment,
      fetcher,
      provider: providerCall,
    });

    const response = await handler(makeRequest({ description: "workload" }));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "INTAKE_UNAVAILABLE" });
    expect(providerCall).not.toHaveBeenCalled();
  });
});
