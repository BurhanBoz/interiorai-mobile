import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import { View, ActivityIndicator } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useAuthStore } from "@/stores/authStore";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { tierAtLeast } from "@/utils/planTier";
import { isFlagSet, setFlag, readCounter, writeCounter } from "@/utils/oneShotFlag";
import { firstResultOfferFlag } from "@/hooks/useFirstResultPaywall";
import { track } from "@/services/analytics";
import { SKIP_WELCOME } from "@/utils/launch";
import { theme } from "@/config/theme";

/**
 * How long a launch will wait for the answers it routes on (subscription
 * state + the first-offer flag). Past this, fail INTO the app: a free user
 * slipping straight to Studio costs one impression; a paying subscriber held
 * on a spinner — or worse, shown a paywall they already bought past — is a
 * real failure.
 */
const SUBSCRIPTION_WAIT_MS = 4000;

/**
 * Cold-start latch. The return offer fires at most once per process, so a
 * navigation that lands back on the index cannot re-open it mid-session.
 * Deliberately NOT persisted: the next cold start is a new visit.
 */
let offerShownThisLaunch = false;

/** Set on an identity's first launch; the launch offer is skipped while it is unset. */
const firstOpenFlag = (userId: string) => `first_open:${userId}`;
const firstOpenAtKey = (userId: string) => `first_open_at:${userId}`;
const FIRST_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The single place that decides where a launch lands.
 *
 * <p>Three eras, each taught by its own telemetry. Through 1.4.4 every
 * non-paying launch hit a paywall: all 16 purchase taps it produced came from
 * people who had generated nothing, median ~10 s in, every one abandoned at
 * Apple's sheet. 1.4.5 sent every launch straight to work and moved the offer
 * to the first result — activation jumped from ~45% to ~88% in a day.
 *
 * <p>This version adds the RETURN visit (founder, 2026-09-06): a free user
 * who has already MET the first-result offer — seen what the product does
 * with their own room, declined, left — opens the next session on the offer
 * again, dismissible as ever. First sessions stay frictionless; the ask
 * repeats only for people with something to remember. The flag it keys on is
 * the first-result offer's own per-user Keychain flag, so pre-1.4.5 users
 * grow into this the first time they render (self-healing, no history call
 * at launch).
 */
export default function RootIndex() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const isLoading = useAuthStore(s => s.isLoading);
  const subscription = useSubscriptionStore(s => s.subscription);
  const subscriptionResolved = useSubscriptionStore(s => s.subscriptionResolved);
  const fetchSubscription = useSubscriptionStore(s => s.fetchSubscription);

  const [waitedLongEnough, setWaitedLongEnough] = useState(false);
  // null = not read yet; the flag read is async (Keychain) and the redirect
  // decision must not run ahead of it.
  const [metFirstOffer, setMetFirstOffer] = useState<boolean | null>(null);
  /** False on this identity's very first launch (2.4.1); null until read. */
  const [openedBefore, setOpenedBefore] = useState<boolean | null>(null);
  /** Epoch ms of that first launch (17 Oct); 0 when the identity predates the stamp. */
  const [firstOpenAt, setFirstOpenAt] = useState<number | null>(null);

  // Build 139 (owner, 10 Dec): the launch no longer stops at the welcome screen. A device
  // with no identity gets its silent guest account here — the same call the welcome
  // screen's button made — and goes on to Studio.
  // Two cases still meet the welcome screen, on purpose:
  //  - a returning account holder whose session died (the last_registered_email hint):
  //    a silent guest would fork them into an empty account; they need the sign-in door;
  //  - the guest account could not be made (offline, server down): the screen is the retry.
  const [silentStartFailed, setSilentStartFailed] = useState(false);
  useEffect(() => {
    if (!SKIP_WELCOME || isLoading || isAuthenticated || silentStartFailed) return;
    let cancelled = false;
    (async () => {
      try {
        const hadAccount = await SecureStore.getItemAsync("last_registered_email").catch(() => null);
        if (cancelled) return;
        if (hadAccount) { setSilentStartFailed(true); return; }
        await useAuthStore.getState().guestLogin();
        track("welcome_skipped", { ok: true });
      } catch {
        track("welcome_skipped", { ok: false });
        if (!cancelled) setSilentStartFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [isLoading, isAuthenticated, silentStartFailed]);

  useEffect(() => {
    const timer = setTimeout(() => setWaitedLongEnough(true), SUBSCRIPTION_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    (async () => {
      try {
        // The id comes from the Keychain, NOT from authStore.user: hydrate()
        // marks the session authenticated immediately and fills the user
        // object from a background /me call. The first version of this gate
        // waited on that object — on a cold start it was still null, the flag
        // was never read, and the 4 s ceiling quietly routed every launch to
        // Studio. Caught in TestFlight T1, 2026-09-06. The Keychain copy is
        // written at login and needs no network.
        const uid = useAuthStore.getState().user?.id
          ?? (await SecureStore.getItemAsync("user_id"));
        if (cancelled) return;
        if (!uid) { setMetFirstOffer(false); setOpenedBefore(true); return; }
        const v = await isFlagSet(firstResultOfferFlag(uid));
        // 2.4.1 (owner, 12 Oct): no offer on the very first open. 197 of 199 people
        // met it before they had seen the product, and in 14 days it sold nothing.
        // Recorded here, on the first launch that reaches this gate, so the second
        // cold start onward is unchanged. Per identity, in the Keychain like the
        // other one-shot flags, so a reinstall does not hand out a second skip.
        const before = await isFlagSet(firstOpenFlag(uid));
        if (!before) await Promise.all([setFlag(firstOpenFlag(uid)), writeCounter(firstOpenAtKey(uid), Date.now())]);
        // When this identity first opened the app, 0 for anyone from before the stamp existed.
        const openedAt = before ? await readCounter(firstOpenAtKey(uid)) : Date.now();
        if (!cancelled) { setMetFirstOffer(v); setOpenedBefore(before); setFirstOpenAt(openedAt); }
      } catch {
        if (!cancelled) { setMetFirstOffer(false); setOpenedBefore(true); }
      }
    })();
    return () => { cancelled = true; };
  }, [isAuthenticated]);

  // The boot chain in _layout fetches plans THEN the subscription; two
  // round-trips can crowd the 4 s window on a slow network. Kicking the
  // (idempotent) fetch directly removes the serialization from this gate's
  // critical path.
  useEffect(() => {
    if (isAuthenticated && !subscriptionResolved) {
      fetchSubscription().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  const spinner = (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.color.surface,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <ActivityIndicator size="large" color={theme.color.goldMidday} />
    </View>
  );

  if (isLoading) return spinner;

  // No identity yet. Until build 139 the welcome screen made one behind its button; now the
  // launch makes it silently (see SKIP_WELCOME) and the welcome screen is only the fallback.
  if (!isAuthenticated) {
    if (SKIP_WELCOME && !silentStartFailed) return spinner;
    return <Redirect href="/(auth)/onboarding" />;
  }

  if (!offerShownThisLaunch) {
    const answersPending = !subscriptionResolved || metFirstOffer === null || openedBefore === null;
    if (answersPending && !waitedLongEnough) return spinner;

    // Only a RESOLVED non-paying answer opens the offer; a timeout falls
    // through to Studio. tierAtLeast is false for FREE and for null alike.
    if (__DEV__) {
      // One line per decision — this gate has now been debugged blind twice.
      console.log("[gate]", { subscriptionResolved, plan: subscription?.planCode,
        metFirstOffer, serverHasGenerated: subscription?.hasGenerated, waitedLongEnough });
    }
    // Device flag OR server truth. The flag answers instantly and covers the
    // second cold start after a first render even if that render's job row
    // vanished; the server copy survives what the device cannot — deletion,
    // sign-out, a new phone. Both found the hard way (founder devices,
    // 2026-09-06/07).
    // 🔴 The "has generated at least once" condition was REMOVED on
    // 2026-09-19 (founder call): a free user now meets the offer on every
    // cold start, generated or not.
    //
    // It is worth knowing what it reverses. 1.4.5 gated the offer on a first
    // result because the first-open placement had an unambiguous log: all 16
    // taps on "buy" came from people who had rendered nothing, a median ~10s
    // after the screen appeared, and every one of them backed out at Apple's
    // sheet. Restoring the condition is adding `&& metOffer` back here.
    // First open: the intro — three real before/afters with a handle, one button —
    // then Studio (build 114, owner 14 Oct). Marked shown so a later navigation back
    // to this index in the same process does not open the offer either.
    // 2.6.0 (owner, 17 Oct): the first open no longer adds the intro on top of onboarding.
    // A new user met six screens before Studio — three onboarding pages, then three intro
    // cards, the Halloween pair twice. Onboarding carries the before/afters (with the
    // slider's shine since build 120); Studio is next. app/intro.tsx stays for a return.
    if (openedBefore === false) {
      offerShownThisLaunch = true;
      return <Redirect href="/(tabs)/studio" />;
    }
    // 17 Oct (owner): no cold-start offer in the first 24 hours either. In the 30 days to
    // 16 Oct this placement was shown 517 times and sold 3; 444 people closed it, and two in
    // three new users never produced a design. The first day belongs to the first result —
    // the FIRST_RESULT offer still asks after it. Identities from before the stamp (openedAt
    // 0) are unchanged.
    const withinFirstDay = firstOpenAt != null && firstOpenAt > 0 && Date.now() - firstOpenAt < FIRST_DAY_MS;
    if (subscriptionResolved
        && !withinFirstDay
        && !tierAtLeast(subscription?.planCode, "BASE")) {
      offerShownThisLaunch = true;
      return <Redirect href={{ pathname: "/paywall", params: { source: "APP_OPEN" } }} />;
    }
  }

  return <Redirect href="/(tabs)/studio" />;
}
