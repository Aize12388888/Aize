import { describe, expect, it } from "vitest";
import { formatProviderFailure } from "./provider";

describe("provider error messages", () => {
  it("turns an insufficient balance response into an actionable message", () => {
    const message = formatProviderFailure(
      402,
      JSON.stringify({
        error: {
          message: "Insufficient Balance",
          type: "insufficient_balance_error",
        },
      }),
    );

    expect(message).toContain("模型账户余额不足");
    expect(message).toContain("充值");
    expect(message).not.toContain("insufficient_balance_error");
    expect(message).not.toContain('"error"');
  });

  it("keeps a concise provider message for other failures", () => {
    const message = formatProviderFailure(
      400,
      JSON.stringify({ error: { message: "model not found" } }),
    );

    expect(message).toContain("400");
    expect(message).toContain("model not found");
    expect(message).not.toContain('"error"');
  });
});
