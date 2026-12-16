import { describe, expect, it } from "vitest";
import {
  formatPersonalRating,
  personalRatingToStored,
  storedPersonalRatingToDisplay,
} from "../../src/utils/rating";

describe("personal rating conversion", () => {
  it("formats stored integer ratings as one-decimal ten-point scores", () => {
    expect(formatPersonalRating(82)).toBe("8.2");
    expect(formatPersonalRating(100)).toBe("10.0");
    expect(formatPersonalRating(5)).toBe("0.5");
    expect(formatPersonalRating(null)).toBe("—");
    expect(formatPersonalRating(undefined)).toBe("—");
    expect(formatPersonalRating(Number.NaN)).toBe("—");
  });

  it("converts user input to stored integer ratings", () => {
    expect(personalRatingToStored(8.2)).toBe(82);
    expect(personalRatingToStored(10)).toBe(100);
    expect(personalRatingToStored(1)).toBe(10);
    expect(personalRatingToStored(7.96)).toBe(80);
    expect(personalRatingToStored(null)).toBeNull();
  });

  it("converts stored ratings back to form values", () => {
    expect(storedPersonalRatingToDisplay(82)).toBe(8.2);
    expect(storedPersonalRatingToDisplay(null)).toBeNull();
  });
});
