import type { PlanCreditRuleResponse } from "@/types/api";
import { create } from "zustand";
import * as creditsService from "@/services/credits";
import { FREE_CREDIT_CEILING } from "@/config/freeTier";

interface CreditState {
    balance: number;
    monthlyLimit: number;
    planCode: string;
    /**
     * V20 / Pricing Strategy V2 — welcome bonus expiry (server-evaluated).
     * ISO-8601 string mirrored from the backend's `welcomeBonusExpiresAt`.
     * Drives the trial banner + countdown in studio header. Null when the
     * user is past the trial or never had one.
     */
    welcomeBonusExpiresAt: string | null;
    welcomeBonusActive: boolean;
    flatRateApplies: boolean;
    pricingPlanCode: string | null;
    effectiveCreditRules: PlanCreditRuleResponse[];
    /** Server's date for the next FREE credit (ISO); null = none pending. */
    nextFreeCreditAt: string | null;
    /** Server's FREE ceiling; falls back to FREE_CREDIT_CEILING for older servers. */
    freeCreditCeiling: number;
    /** False = one free credit, once: nothing on screen may promise a refill. */
    freeCreditRecurring: boolean;
    /**
     * What one design costs once the account pays (server: designCredits, 5 since V212). 0 = an older server
     * that does not say: nothing is shown in designs then.
     */
    designCredits: number;
    /** The server's one free design is still unspent (firstDesignFree, 22 Dec 2026); false on an older server. */
    firstDesignFree: boolean;
    /** 4.3.0 trial state as the balance endpoint reports it; null = the server did not say. */
    inTrial: boolean | null;
    trialEndsAt: string | null;
    trialDesigns: number | null;
    fetchBalance: () => Promise<void>;
    canAfford: (cost: number) => boolean;
    /**
     * Wipe in-memory credit state. Called by {@code authStore.logout} so the
     * next user signing in on the same device doesn't briefly see the previous
     * user's balance. The next {@code fetchBalance} re-populates from the API.
     */
    reset: () => void;
}

const initialCreditState = (): Pick<
    CreditState,
    "balance" | "monthlyLimit" | "planCode" | "welcomeBonusExpiresAt" | "welcomeBonusActive"
    | "flatRateApplies" | "pricingPlanCode" | "effectiveCreditRules" | "nextFreeCreditAt" | "freeCreditCeiling" | "freeCreditRecurring" | "designCredits" | "firstDesignFree"
    | "inTrial" | "trialEndsAt" | "trialDesigns"
> => ({
    balance: 0,
    monthlyLimit: 0,
    planCode: "FREE",
    welcomeBonusExpiresAt: null,
    welcomeBonusActive: false,
    flatRateApplies: true,
    pricingPlanCode: null,
    effectiveCreditRules: [],
    nextFreeCreditAt: null,
    freeCreditCeiling: FREE_CREDIT_CEILING,
    freeCreditRecurring: true,
    designCredits: 0,
    firstDesignFree: false,
    inTrial: null,
    trialEndsAt: null,
    trialDesigns: null,
});

export const useCreditStore = create<CreditState>((set, get) => ({
    ...initialCreditState(),

    fetchBalance: async () => {
        const data = await creditsService.getBalance();
        set({
            balance: data.balance,
            monthlyLimit: data.monthlyLimit,
            planCode: data.planCode,
            welcomeBonusExpiresAt: data.welcomeBonusExpiresAt ?? null,
            welcomeBonusActive: data.welcomeBonusActive ?? false,
            // Default true: an unknown balance is safest read as FREE, which
            // shows the lower number rather than promising a discount.
            flatRateApplies: data.flatRateApplies ?? true,
            pricingPlanCode: data.pricingPlanCode ?? null,
            effectiveCreditRules: data.creditRules ?? [],
            nextFreeCreditAt: data.nextFreeCreditAt ?? null,
            freeCreditCeiling: data.freeCreditCeiling ?? FREE_CREDIT_CEILING,
            freeCreditRecurring: data.freeCreditRecurring ?? true,
            designCredits: data.designCredits ?? 0,
            firstDesignFree: data.firstDesignFree === true,
            inTrial: typeof data.inTrial === "boolean" ? data.inTrial : null,
            trialEndsAt: data.trialEndsAt ?? null,
            trialDesigns: typeof data.trialDesigns === "number" ? data.trialDesigns : null,
        });
    },

    canAfford: (cost) => get().balance >= cost,

    reset: () => set(initialCreditState()),
}));
