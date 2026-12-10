import { Skeleton, SkeletonRegion, SkeletonText } from "@/components/admin/ui/skeleton";
import { SKELETON_DELAY_MS, SKELETON_MIN_MS, useSkeletonGate } from "@/lib/skeleton-gate";
import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("useSkeletonGate", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays hidden when the data arrives before the delay", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ pending }) => useSkeletonGate(pending), {
      initialProps: { pending: true },
    });
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS - 1);
    });
    rerender({ pending: false });
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS + SKELETON_MIN_MS);
    });
    expect(result.current).toBe(false);
  });

  it("shows after the delay and stays up for the minimum time", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ pending }) => useSkeletonGate(pending), {
      initialProps: { pending: true },
    });
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    expect(result.current).toBe(true);
    rerender({ pending: false });
    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_MS - 1);
    });
    expect(result.current).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(false);
  });

  it("keeps the current skeleton when a refresh is still pending", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ pending }) => useSkeletonGate(pending), {
      initialProps: { pending: true },
    });
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    rerender({ pending: false });
    act(() => {
      vi.advanceTimersByTime(50);
    });
    rerender({ pending: true });
    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_MS);
    });
    expect(result.current).toBe(true);
  });

  it("does not show while data is already on screen", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useSkeletonGate(false));
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS + SKELETON_MIN_MS);
    });
    expect(result.current).toBe(false);
  });
});

describe("skeleton kit", () => {
  it("marks the region busy and names it for assistive tech", () => {
    render(
      <SkeletonRegion name="dashboard">
        <SkeletonText className="w-24" />
        <Skeleton className="h-9 w-28" />
      </SkeletonRegion>,
    );
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-busy", "true");
    expect(region).toHaveAttribute("data-skeleton", "dashboard");
    expect(region).toHaveTextContent("Loading…");
    expect(region.querySelector(".admin-skeleton")).toBeTruthy();
  });
});
