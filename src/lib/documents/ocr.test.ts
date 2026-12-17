import { describe, expect, it } from "vitest";
import { isUsableImageOcr } from "./ocr";

describe("image OCR quality", () => {
  it("rejects low-confidence OCR noise", () => {
    expect(
      isUsableImageOcr(
        "y- NA\n有 中 /局 NS NS\n办 展 、 A\n全 本",
        27,
      ),
    ).toBe(false);
  });

  it("accepts readable image text", () => {
    expect(isUsableImageOcr("年度计划：完成资料问答闭环", 82)).toBe(true);
  });
});
