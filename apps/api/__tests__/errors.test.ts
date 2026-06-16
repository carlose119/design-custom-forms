import { describe, it, expect } from "vitest";
import { AppError } from "../src/lib/errors.js";
import { ErrorCode } from "@repo/types";

describe("AppError", () => {
  it("carries code, status, and message", () => {
    const err = new AppError(ErrorCode.VALIDATION, 400, "Invalid input");
    expect(err.code).toBe(ErrorCode.VALIDATION);
    expect(err.status).toBe(400);
    expect(err.message).toBe("Invalid input");
    expect(err instanceof Error).toBe(true);
  });

  it("is distinguishable from generic Error", () => {
    const err = new AppError(ErrorCode.NOT_FOUND, 404, "Not found");
    expect(err instanceof AppError).toBe(true);
  });

  it("factory UNAUTHENTICATED returns 401", () => {
    const err = AppError.unauthenticated();
    expect(err.status).toBe(401);
    expect(err.code).toBe(ErrorCode.UNAUTHENTICATED);
  });

  it("factory emailTaken returns 409", () => {
    const err = AppError.emailTaken();
    expect(err.status).toBe(409);
    expect(err.code).toBe(ErrorCode.EMAIL_TAKEN);
  });

  it("factory rateLimited returns 429", () => {
    const err = AppError.rateLimited();
    expect(err.status).toBe(429);
    expect(err.code).toBe(ErrorCode.RATE_LIMITED);
  });
});
