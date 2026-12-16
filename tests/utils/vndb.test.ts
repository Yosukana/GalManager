import { describe, expect, it } from "vitest";
import {
  formatVndbDate,
  formatVndbLength,
  formatVndbPlatform,
  formatVndbScore,
} from "../../src/utils/vndb";

describe("VNDB formatting helpers", () => {
  it("formats scores, lengths, dates and platforms", () => {
    expect(formatVndbScore(82.4)).toBe("8.2");
    expect(formatVndbScore(null)).toBe("暂无评分");
    expect(formatVndbLength(150)).toBe("2 小时 30 分钟");
    expect(formatVndbLength(45)).toBe("45 分钟");
    expect(formatVndbDate("TBA")).toBe("未定");
    expect(formatVndbPlatform("win")).toBe("Windows");
    expect(formatVndbPlatform("unknown")).toBe("unknown");
  });
});
