import { useCreditStore } from "@/stores/creditStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";

/** What the server says about an Apple free trial this account is inside. */
export type TrialState = {
    inTrial: boolean;
    /** When the trial converts and the plan's full credits arrive; null when the server did not say. */
    endsAt: Date | null;
    /** How many designs the trial allowance covers; null when the server did not say. */
    designs: number | null;
};

const NOT_IN_TRIAL: TrialState = { inTrial: false, endsAt: null, designs: null };

/**
 * The trial state from whichever answer carries it (4.3.0).
 *
 * <p>The subscription answer is asked first, then the balance. Written to fail closed: a server that
 * sends none of {@code inTrial / trialEndsAt / trialDesigns} means "not in a trial", and so does a
 * date that has passed — a stale answer must never keep someone on the trial sheet after Apple has
 * charged them. Where {@code inTrial} is absent but a trial end is still ahead (the field V72 already
 * sends), that is a trial.
 */
export function readTrialState(
    sub: { inTrial?: boolean | null; trialEndsAt?: string | null; trialDesigns?: number | null } | null | undefined,
    wallet: { inTrial?: boolean | null; trialEndsAt?: string | null; trialDesigns?: number | null } | null | undefined,
    now: number = Date.now(),
): TrialState {
    const flag = typeof sub?.inTrial === "boolean" ? sub.inTrial
        : typeof wallet?.inTrial === "boolean" ? wallet.inTrial : null;
    const iso = sub?.trialEndsAt ?? wallet?.trialEndsAt ?? null;
    const parsed = iso ? new Date(iso) : null;
    const endsAt = parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
    const ahead = !!endsAt && endsAt.getTime() > now;
    // An explicit "no" wins; an explicit "yes" still needs the date not to have passed.
    const inTrial = flag === false ? false : flag === true ? (endsAt ? ahead : true) : ahead;
    if (!inTrial) return NOT_IN_TRIAL;
    const n = sub?.trialDesigns ?? wallet?.trialDesigns ?? null;
    return { inTrial: true, endsAt, designs: typeof n === "number" && n > 0 ? n : null };
}

export function useTrialState(): TrialState {
    const sub = useSubscriptionStore((s) => s.subscription);
    const inTrial = useCreditStore((s) => s.inTrial);
    const trialEndsAt = useCreditStore((s) => s.trialEndsAt);
    const trialDesigns = useCreditStore((s) => s.trialDesigns);
    return readTrialState(sub, { inTrial, trialEndsAt, trialDesigns });
}

/** The same answer outside React — for the generate path, which decides at the moment of the tap. */
export function currentTrialState(): TrialState {
    const c = useCreditStore.getState();
    return readTrialState(useSubscriptionStore.getState().subscription, c);
}
