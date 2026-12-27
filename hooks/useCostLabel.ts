import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useCreditStore } from "@/stores/creditStore";

/** The three design kinds that cost one design's price (V212: the same 5 credits each). */
export const DESIGN_FEATURES = new Set(["INTERIOR_REDESIGN", "EMPTY_ROOM", "SEASONAL_DECOR"]);

/**
 * How a price is written on screen (4.3.0, owner 12 Dec: "kredi = tasarım").
 *
 * <p>Before this, a free account read "1 credit" under every design — the FREE flat rate — and after buying 20
 * credits found a design cost 5. Nothing on screen had been wrong, yet a pack looked like twenty designs and
 * bought four. Now:
 * <ul>
 *   <li>a paying account sees the credits it is charged, as before;</li>
 *   <li>a free account that can pay with its free credit sees "Free design" — never a credit count;</li>
 *   <li>a free account that cannot sees what the design will cost once it buys (the server's
 *       {@code designCredits} plus any extra pieces), because that is the price it is about to meet. For
 *       anything that is not a design there is no such number, so nothing is shown.</li>
 * </ul>
 */
export function useCostLabel() {
    const { t } = useTranslation();
    const flat = useCreditStore((s) => s.flatRateApplies);
    const balance = useCreditStore((s) => s.balance);
    const designCredits = useCreditStore((s) => s.designCredits);
    const freeCeiling = useCreditStore((s) => s.freeCreditCeiling);
    const firstFree = useCreditStore((s) => s.firstDesignFree);

    return useCallback(
        (cost: number | null | undefined, opts?: { design?: boolean; extras?: number }): string | null => {
            if (cost == null) return null;
            // The one design a new account is given (22 Dec 2026): its credits cover exactly a design, and
            // that is said as "Free design", not as a number (no count: with one, "5 free credits"). Anything
            // dearer than the gift — a piece, the New model, 4K — shows its price.
            if (firstFree && opts?.design && balance >= cost && cost <= designCredits) return t("studio.free_cost");
            if (!flat) return t("studio.credit_cost", { count: cost });
            // "Free design" only while the server hands out a free design at all (4.3.0: the free
            // credit can be switched off server-side — ceiling 0). Credits a free account still holds
            // then are a balance like any other, shown as what the design takes from it.
            if (balance >= cost) return t(freeCeiling > 0 ? "studio.free_cost" : "studio.credit_cost", { count: cost });
            if (opts?.design && designCredits > 0) {
                return t("studio.credit_cost", { count: designCredits + Math.max(0, opts.extras ?? 0) });
            }
            return null;
        },
        [flat, balance, designCredits, freeCeiling, firstFree, t],
    );
}

/** How many designs a number of credits buys at the paid price; 0 when the server has not said the price. */
export function designsFor(credits: number | null | undefined, designCredits: number): number {
    if (!credits || designCredits <= 0) return 0;
    return Math.floor(credits / designCredits);
}
