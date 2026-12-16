import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { inspectEnvironment } from "./check-env.mjs";

const validEnvironment = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "server-side-key-with-enough-length",
  RESEND_API_KEY: "re_1234567890abcdefgh",
  RESEND_FROM_EMAIL: "reports@example.com",
  APP_URL: "http://localhost:3000",
};

describe("inspectEnvironment", () => {
  it("recognizes complete configuration without returning any values", () => {
    const checks = inspectEnvironment(validEnvironment);

    expect(checks.filter((check) => check.required && !check.ready)).toEqual([]);
    expect(checks.find((check) => check.name === "SUPABASE_URL")?.status).toBe(
      "looks valid",
    );
    expect(JSON.stringify(checks)).not.toContain("server-side-key");
  });

  it("reports missing required and optional settings without exposing values", () => {
    const checks = inspectEnvironment({});

    expect(checks.filter((check) => check.required && !check.ready)).toHaveLength(
      2,
    );
    expect(
      checks.find((check) => check.name === "GOOGLE_AI_STUDIO_API_KEY"),
    ).toMatchObject({ required: false, status: "missing", ready: true });
  });

  it("rejects present values with an unrecognized format", () => {
    const checks = inspectEnvironment({
      ...validEnvironment,
      APP_URL: "not-a-url",
    });

    expect(checks.find((check) => check.name === "APP_URL")).toMatchObject({
      status: "present",
      ready: false,
    });
  });

  it("does not treat unrelated inherited credentials as project configuration", () => {
    const script = resolve("scripts/check-env.mjs");
    // Run from a temp directory that has no .env.local so inherited env vars
    // are the only source — the script must delete them before loading.
    const tmpDir = mkdtempSync(join(tmpdir(), "check-env-"));
    const result = spawnSync(process.execPath, [script], {
      cwd: tmpDir,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        SUPABASE_URL: "https://unrelated-project.example",
        SUPABASE_SERVICE_ROLE_KEY: "unrelated-inherited-test-value",
      },
    });

    rmSync(tmpDir, { recursive: true, force: true });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("SUPABASE_URL: missing");
    expect(result.stdout).not.toContain("unrelated-project");
    expect(result.stdout).not.toContain("unrelated-inherited");
  });
});
