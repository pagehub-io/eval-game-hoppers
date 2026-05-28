import { describe, it, expect } from "vitest";
import { buildShareUrl, sharedBannerText } from "../src/share.js";

describe("share url", () => {
  it("contains score and seed as query params (pillar 2 contract)", () => {
    const url = buildShareUrl("http://host.docker.internal:8005", 6, "hop-test-001");
    expect(url).toContain("score=6");
    expect(url).toContain("seed=hop-test-001");
  });

  it("does not double up slashes regardless of trailing slash on origin", () => {
    expect(buildShareUrl("https://h/", 3, "s")).toBe("https://h/?score=3&seed=s");
    expect(buildShareUrl("https://h", 3, "s")).toBe("https://h/?score=3&seed=s");
  });
});

describe("shared banner text", () => {
  it("includes the score digit (grader greps for it)", () => {
    expect(sharedBannerText(6, "hop-test-001")).toContain("6");
    expect(sharedBannerText(6, "hop-test-001")).toBe("You scored 6 on seed hop-test-001");
  });
});
