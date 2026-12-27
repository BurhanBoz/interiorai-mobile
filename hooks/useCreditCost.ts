import { useStudioStore } from "@/stores/studioStore";
import { useCreditStore } from "@/stores/creditStore";
import { pickFor, usePicturePickStore } from "@/stores/picturePickStore";
import type { DesignMode } from "@/types/api";
import { useEffectiveCreditRules, useEffectiveFeatures } from "@/hooks/useEntitlement";
import { resolveFeatureCode } from "@/utils/featureCode";

/**
 * What this generation is about to cost, in the credits the backend will
 * actually take.
 *
 * <p>It mirrors PlanEntitlementServiceImpl + JobServiceImpl step 5 in the
 * same order they run: a plan rule if one matches, otherwise the feature's
 * base price plus one per extra variant, then +1 per extra reference image
 * or catalogue piece, then the FREE flat rate.
 *
 * <p><b>The fallback is not a fallback.</b> plan_credit_rules is empty in
 * production, so no rule ever matches and the feature's own creditsPerUse IS
 * the price. Without it this hook returned {@code 0 + extraRefCount}: a plain
 * redesign displayed as free, and a redesign with two catalogue pieces
 * displayed as 2 when the charge was 1. The number on screen was the
 * reference count wearing a credit label.
 *
 * <p><b>Why flatRateApplies comes from the server.</b> It depends on the
 * plan, on the trial window, and on whether a bought pack is still held —
 * three facts the client would have to reassemble and keep in step. It is
 * one boolean on the balance response, evaluated by the same predicate that
 * charges (JobServiceImpl.freeFlatRateApplies). This file has drifted from
 * the backend before; that is the drift being designed out.
 *
 * <p>Resolves the feature code from mode AND quality tier — REDESIGN with
 * HD/ULTRA_HD maps to HD_REDESIGN, which is priced under a different code
 * (V25 schema split, see utils/featureCode.ts).
 *
 * <p>4.5.0: the picked model and size add their credits last, after the flat rate — the order
 * JobServiceImpl charges in (PicturePick).
 *
 * @param forMode what is being ordered when that is not the studio's mode yet: Magic Edit's screen
 *   turns the studio to INPAINT only on the tap that saves the mask, and until then the price under
 *   its button would be the redesign's, pieces and pick included.
 */
export function useCreditCost(forMode?: DesignMode) {
    const rules = useEffectiveCreditRules();
    const features = useEffectiveFeatures();
    const flatRateApplies = useCreditStore((s) => s.flatRateApplies);
    const studio = useStudioStore();
    const { qualityTier, numOutputs } = studio;
    const mode = forMode ?? studio.mode;
    // Magic Edit carries no pieces and no style references (useGenerate sends none).
    const extraStyleRefs = mode === "INPAINT" ? [] : studio.extraStyleRefs;
    const objectRefs = mode === "INPAINT" ? [] : studio.objectRefs;
    const pick = pickFor(usePicturePickStore(), mode, numOutputs);

    const featureCode = resolveFeatureCode(mode, qualityTier);

    const rule = rules.find(
        (r) =>
            r.featureCode === featureCode &&
            r.qualityTier === qualityTier &&
            r.numOutputs === numOutputs,
    );

    // orElse(1) matches the backend's own default for an unknown feature:
    // fail expensive, never free.
    const perUse = features.find((f) => f.featureCode === featureCode)?.creditsPerUse ?? 1;
    const base = rule?.creditCost ?? perUse + Math.max(numOutputs - 1, 0);

    // The clamp lands on the BASE, then the attachments are added — the order
    // the backend uses (JobServiceImpl.totalCreditCost). Clamping the total
    // would show 1 for a free user who attached three catalogue pieces and
    // will be charged 4.
    const clamped = flatRateApplies && base > 1 ? 1 : base;
    // 2.4.1: on the FREE flat rate the first furniture piece is included — the
    // same rule as JobServiceImpl.totalCreditCost(…, objectRefCount). Without it a
    // free user with one credit who added one piece was sent to "out of credits".
    const includedPiece = flatRateApplies && objectRefs.length > 0 ? 1 : 0;
    const extraRefCount = extraStyleRefs.length + objectRefs.length - includedPiece;

    // What the same request costs at the paid rate, less the design itself: every piece and style reference,
    // none included (useCostLabel adds the server's design price to it).
    // The picked model and size cost the same whoever pays.
    const paidExtras = extraStyleRefs.length + objectRefs.length + pick.extraCredits;

    return { cost: clamped + extraRefCount + pick.extraCredits, featureCode, paidExtras };
}
