import { create } from "zustand";
import * as creditPacksService from "@/services/creditPacks";
import * as iap from "@/services/iap";
import { useCreditStore } from "./creditStore";
import { useSubscriptionStore } from "./subscriptionStore";
import type { CreditPackResponse, CreditPackPurchaseResponse } from "@/types/api";

interface CreditPacksState {
    packs: CreditPackResponse[];
    loading: boolean;
    purchasing: string | null;
    lastPurchase: CreditPackPurchaseResponse | null;
    error: string | null;

    fetchPacks: () => Promise<void>;
    purchase: (packCode: string) => Promise<CreditPackPurchaseResponse>;
    clearError: () => void;
}

export const useCreditPacksStore = create<CreditPacksState>((set) => ({
    packs: [],
    loading: false,
    purchasing: null,
    lastPurchase: null,
    error: null,

    fetchPacks: async () => {
        set({ loading: true, error: null });
        try {
            const packs = await creditPacksService.listCreditPacks();
            set({ packs, loading: false });
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : "Failed to load credit packs";
            set({ error: message, loading: false });
        }
    },

    purchase: async (packCode) => {
        set({ purchasing: packCode, error: null });
        try {
            const result = await iap.purchasePack(packCode);
            // Sync local balance with the server-authoritative newBalance.
            useCreditStore.setState({ balance: result.newBalance });
            set({ purchasing: null, lastPurchase: result });
            // 4.0.0: a pack changes more than the wallet. Anyone who has ever bought
            // one is a payer and is no longer watermarked, and the app reads that
            // from the subscription (useEffectiveWatermark) — so it is read again
            // here, for every screen that sells a pack. Not awaited: the purchase
            // is done, and a slow read must not hold its screen.
            useSubscriptionStore.getState().fetchSubscription().catch(() => {});
            return result;
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : "Purchase failed";
            set({ purchasing: null, error: message });
            throw e;
        }
    },

    clearError: () => set({ error: null }),
}));
