import { create } from "zustand";

/**
 * The "your trial includes N designs" sheet (4.3.0). Mounted once at the root; opened by the generate
 * path when someone inside a free trial has too few credits for a design.
 */
interface TrialLimitState {
    visible: boolean;
    open: () => void;
    close: () => void;
}

export const useTrialLimitStore = create<TrialLimitState>((set, get) => ({
    visible: false,
    open: () => { if (!get().visible) set({ visible: true }); },
    close: () => set({ visible: false }),
}));
