import { describe, expect, it } from "vitest";
import { assertPublicHttpUrl } from "./web";

describe("web URL safety", () => {
  it("accepts public HTTP URLs", () => {
    expect(assertPublicHttpUrl("https://example.com/article").hostname).toBe(
      "example.com",
    );
  });

  it("blocks local, private, credential-bearing and non-HTTP URLs", () => {
    for (const url of [
      "http://localhost:3000/admin",
      "http://127.0.0.1/private",
      "http://192.168.1.2/router",
      "http://10.0.0.3/secret",
      "file:///C:/secret.txt",
      "https://user:pass@example.com/",
    ]) {
      expect(() => assertPublicHttpUrl(url)).toThrow();
    }
  });
});

