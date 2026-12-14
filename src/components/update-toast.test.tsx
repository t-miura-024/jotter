/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UpdateToast } from "./update-toast";

type RegisterSWOptions = {
  onRegisteredSW?: (swUrl: string, registration?: ServiceWorkerRegistration) => void;
};

const { useRegisterSW } = vi.hoisted(() => ({ useRegisterSW: vi.fn() }));

vi.mock("virtual:pwa-register/react", () => ({ useRegisterSW }));

const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

let options: RegisterSWOptions | undefined;

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
}

function mount(registration: unknown) {
  const view = render(<UpdateToast />);
  act(() => {
    options?.onRegisteredSW?.("/sw.js", registration as ServiceWorkerRegistration);
  });
  return view;
}

async function fireVisibilityChange(state: DocumentVisibilityState) {
  setVisibility(state);
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  options = undefined;
  setVisibility("hidden");
  useRegisterSW.mockImplementation((registerOptions: RegisterSWOptions) => {
    options = registerOptions;
    return {
      needRefresh: [false, vi.fn()],
      offlineReady: [false, vi.fn()],
      updateServiceWorker: vi.fn(),
    };
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("UpdateToast", () => {
  it("前面復帰時に registration.update を呼ぶ（hidden のままでは呼ばない）", async () => {
    const registration = { update: vi.fn().mockResolvedValue(undefined) };
    mount(registration);

    await fireVisibilityChange("hidden");
    expect(registration.update).not.toHaveBeenCalled();

    await fireVisibilityChange("visible");
    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it("60分ごとに registration.update を呼ぶ", async () => {
    vi.useFakeTimers();
    const registration = { update: vi.fn().mockResolvedValue(undefined) };
    mount(registration);

    await act(async () => {
      vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    });
    expect(registration.update).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    });
    expect(registration.update).toHaveBeenCalledTimes(2);
  });

  it("実行中の update がある間は重ねて呼ばない", async () => {
    const registration = { update: vi.fn().mockReturnValue(new Promise(() => {})) };
    mount(registration);

    await fireVisibilityChange("visible");
    await fireVisibilityChange("visible");

    expect(registration.update).toHaveBeenCalledTimes(1);
  });

  it("registration が undefined でも前面復帰で落ちない", async () => {
    mount(undefined);

    await expect(fireVisibilityChange("visible")).resolves.toBeUndefined();
  });

  it("アンマウント後は update を呼ばない", async () => {
    vi.useFakeTimers();
    const registration = { update: vi.fn().mockResolvedValue(undefined) };
    const { unmount } = mount(registration);

    act(() => {
      unmount();
    });

    await act(async () => {
      vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    });
    await fireVisibilityChange("visible");

    expect(registration.update).not.toHaveBeenCalled();
  });
});
