import { describe, expect, it } from "vitest";
import { ValidationError } from "../../src/errors";
import {
  getParentWindowsPath,
  isWindowsPathInside,
  normalizeWindowsPath,
  windowsPathKey,
} from "../../src/utils/validation";

describe("Windows path helpers", () => {
  it("normalizes separators and trailing slashes", () => {
    expect(normalizeWindowsPath("E:/Games//Example/")).toBe(
      "E:\\Games\\Example",
    );
    expect(normalizeWindowsPath("E:\\")).toBe("E:\\");
    expect(normalizeWindowsPath("  E:\\Games\\Example  ")).toBe(
      "E:\\Games\\Example",
    );
    expect(() => normalizeWindowsPath("   ")).toThrow(ValidationError);
  });

  it("builds case-insensitive keys", () => {
    expect(windowsPathKey("E:/Games//Example/")).toBe("e:\\games\\example");
    expect(windowsPathKey("e:\\games\\EXAMPLE\\")).toBe("e:\\games\\example");
  });

  it("returns immediate parents including drive and UNC roots", () => {
    expect(getParentWindowsPath("E:\\Games\\Example")).toBe("E:\\Games");
    expect(getParentWindowsPath("E:\\Games")).toBe("E:\\");
    expect(getParentWindowsPath("E:\\")).toBeNull();
    expect(getParentWindowsPath("\\\\Server\\Share\\Games")).toBe(
      "\\\\Server\\Share",
    );
    expect(getParentWindowsPath("\\\\Server\\Share")).toBeNull();
  });

  it("detects containment without matching sibling prefixes", () => {
    expect(isWindowsPathInside("E:\\Games", "E:\\Games\\One")).toBe(true);
    expect(isWindowsPathInside("E:\\Games", "e:/games/")).toBe(true);
    expect(isWindowsPathInside("E:\\Game", "E:\\Games")).toBe(false);
    expect(isWindowsPathInside("E:\\Games", "E:\\Games2\\One")).toBe(false);
  });
});
