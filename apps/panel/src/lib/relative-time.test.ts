import { formatRelative } from "@/lib/relative-time";
import { describe, expect, it } from "vitest";

const now = Date.parse("2026-11-30T18:00:00Z");

describe("formatRelative", () => {
  it("describes recent and future times", () => {
    expect(formatRelative(new Date(now - 10_000).toISOString(), now)).toBe("just now");
    expect(formatRelative(new Date(now - 5 * 60_000).toISOString(), now)).toBe("5 minutes ago");
    expect(formatRelative(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe("3 hours ago");
    expect(formatRelative(new Date(now + 2 * 86_400_000).toISOString(), now)).toBe("in 2 days");
  });

  it("keeps a calendar date after a week", () => {
    const value = new Date(now - 10 * 86_400_000).toISOString();
    expect(formatRelative(value, now)).toBe(new Date(value).toLocaleString());
  });

  it("returns a dash for an empty value", () => {
    expect(formatRelative(null, now)).toBe("—");
  });
});
