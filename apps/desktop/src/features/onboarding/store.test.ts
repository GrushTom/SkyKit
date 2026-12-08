import { beforeEach, describe, expect, it } from "vitest";

import { TOUR_STEPS, TOUR_STORAGE_KEY } from "./steps";
import { currentStep, readProgress, shouldAutoStart, useOnboardingStore } from "./store";

describe("currentStep", () => {
  it("returns the requested step", () => {
    expect(currentStep(2).id).toBe(TOUR_STEPS[2]?.id);
  });

  it("falls back to the first step for out-of-range indexes", () => {
    expect(currentStep(-3).id).toBe("welcome");
    expect(currentStep(999).id).toBe("welcome");
  });
});

describe("useOnboardingStore", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useOnboardingStore.setState({ active: false, index: 0 });
  });

  it("starts inactive", () => {
    expect(useOnboardingStore.getState().active).toBe(false);
  });

  it("start() opens the tour from the first step", () => {
    useOnboardingStore.getState().start();
    expect(useOnboardingStore.getState().active).toBe(true);
    expect(useOnboardingStore.getState().index).toBe(0);
  });

  it("next() advances and prev() goes back", () => {
    const store = useOnboardingStore.getState();
    store.start();
    store.next();
    expect(useOnboardingStore.getState().index).toBe(1);
    useOnboardingStore.getState().prev();
    expect(useOnboardingStore.getState().index).toBe(0);
  });

  it("prev() does not go below the first step", () => {
    useOnboardingStore.getState().start();
    useOnboardingStore.getState().prev();
    expect(useOnboardingStore.getState().index).toBe(0);
  });

  it("next() on the last step finishes the tour and records completion", () => {
    useOnboardingStore.getState().start();
    useOnboardingStore.setState({ index: TOUR_STEPS.length - 1 });
    useOnboardingStore.getState().next();

    expect(useOnboardingStore.getState().active).toBe(false);
    expect(useOnboardingStore.getState().index).toBe(0);
    expect(readProgress().status).toBe("done");
    expect(shouldAutoStart()).toBe(false);
  });

  it("finish() records completion so the tour does not auto-start again", () => {
    useOnboardingStore.getState().start();
    useOnboardingStore.getState().finish();
    expect(useOnboardingStore.getState().active).toBe(false);
    expect(JSON.parse(window.localStorage.getItem(TOUR_STORAGE_KEY) ?? "{}")).toMatchObject({
      status: "done",
    });
    expect(shouldAutoStart()).toBe(false);
  });
});

describe("readProgress", () => {
  it("treats a corrupted payload as pending", () => {
    window.localStorage.setItem(TOUR_STORAGE_KEY, "{not json");
    expect(readProgress().status).toBe("pending");
    expect(shouldAutoStart()).toBe(true);
  });

  it("treats a foreign version payload without status as pending", () => {
    window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify({ version: 1 }));
    expect(readProgress().status).toBe("pending");
  });
});
