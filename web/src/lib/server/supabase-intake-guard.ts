import "server-only";
import { createHmac } from "node:crypto";

export type IntakeDatabaseConfig = {
  url: string;
  serviceRoleKey: string;
};

export class IntakeGuardUnavailableError extends Error {
  constructor() {
    super("Intake guard is unavailable.");
    this.name = "IntakeGuardUnavailableError";
  }
}

function getRpcUrl(config: IntakeDatabaseConfig, functionName: string): string {
  let url: URL;
  try {
    url = new URL(config.url);
  } catch {
    throw new IntakeGuardUnavailableError();
  }
  if (
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && url.hostname === "localhost")) ||
    !/^[a-z0-9_]+$/.test(functionName)
  ) {
    throw new IntakeGuardUnavailableError();
  }
  return `${url.origin}/rest/v1/rpc/${functionName}`;
}

async function callRpc(
  config: IntakeDatabaseConfig,
  functionName: string,
  parameters: Record<string, string | number>,
  fetcher: typeof fetch,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(getRpcUrl(config, functionName), {
      method: "POST",
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(parameters),
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
  } catch {
    throw new IntakeGuardUnavailableError();
  }
  if (!response.ok) {
    throw new IntakeGuardUnavailableError();
  }
  try {
    return await response.json();
  } catch {
    throw new IntakeGuardUnavailableError();
  }
}

export function hashIntakeSubject(ipAddress: string, key: string): string {
  return createHmac("sha256", key).update(ipAddress).digest("hex");
}

export async function consumeIntakeRateLimit(
  config: IntakeDatabaseConfig,
  subjectHash: string,
  fetcher: typeof fetch,
): Promise<boolean> {
  const result = await callRpc(
    config,
    "consume_api_rate_limit",
    {
      p_route: "intake",
      p_subject_hash: subjectHash,
      p_window_seconds: 600,
      p_limit: 5,
    },
    fetcher,
  );
  if (typeof result !== "boolean") {
    throw new IntakeGuardUnavailableError();
  }
  return result;
}

export async function reserveIntakeSpend(
  config: IntakeDatabaseConfig,
  amountUsd: number,
  fetcher: typeof fetch,
): Promise<string | null> {
  const result = await callRpc(
    config,
    "reserve_daily_llm_spend",
    { p_amount_usd: amountUsd },
    fetcher,
  );
  if (result === null) {
    return null;
  }
  if (
    typeof result !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      result,
    )
  ) {
    throw new IntakeGuardUnavailableError();
  }
  return result;
}

export async function settleIntakeSpend(
  config: IntakeDatabaseConfig,
  reservationId: string,
  actualUsd: number,
  fetcher: typeof fetch,
): Promise<boolean> {
  const result = await callRpc(
    config,
    "settle_daily_llm_spend",
    {
      p_reservation_id: reservationId,
      p_actual_usd: actualUsd,
    },
    fetcher,
  );
  if (typeof result !== "boolean") {
    throw new IntakeGuardUnavailableError();
  }
  return result;
}
