import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "@/domain/errors";
import { logError } from "@/lib/observability/logger";

export function requestId() {
  return `req_${crypto.randomUUID()}`;
}

export function apiError(error: unknown, id = requestId()) {
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "입력값을 확인해 주세요.",
          requestId: id,
          retryable: false,
          issues: error.issues,
        },
      },
      { status: 400 },
    );
  }
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, requestId: id, retryable: error.retryable } },
      { status: error.status },
    );
  }
  logError("api.unhandled", { requestId: id, errorType: error instanceof Error ? error.name : typeof error });
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: "요청을 처리하지 못했습니다.", requestId: id, retryable: false } },
    { status: 500 },
  );
}

export function noStoreJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, { ...init, headers: { "Cache-Control": "no-store", ...(init?.headers ?? {}) } });
}
