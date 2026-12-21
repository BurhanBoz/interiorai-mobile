import { useEffect, useMemo, useRef, useState } from "react";
import { useCatalogStore } from "@/stores/catalogStore";
import { catalogName } from "@/utils/catalogI18n";
import {
    View, Text, Pressable, ScrollView, ActivityIndicator, Alert, Linking, Dimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { theme } from "@/config/theme";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { PaywallHero, type PaywallHeroSpec } from "@/components/paywall/PaywallHero";
import { PaywallPlanRow, FadeSwapText } from "@/components/paywall/PaywallPlanRow";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { useStorePricesStore } from "@/stores/storePricesStore";
import { useCreditPacksStore } from "@/stores/creditPacksStore";
import { useCreditStore } from "@/stores/creditStore";
import { designsFor } from "@/hooks/useCostLabel";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { formatProductPrice, isFreeTrial, trialDays, trialEndFrom } from "@/utils/price";
import { useTrialState } from "@/hooks/useTrialState";
import * as iap from "@/services/iap";
import { recordPaywallEvent } from "@/services/telemetry";
import { listJobs } from "@/services/jobs";
import { getFileDownloadUrl } from "@/services/files";
import {
    purchaseAlertKeys,
    reportPurchaseOutcome,
    reportPurchaseSuccess,
} from "@/services/purchaseOutcome";
import { track } from "@/services/analytics";
import { planTier, tierRank } from "@/utils/planTier";
import type { PlanResponse } from "@/types/api";
import { usePostPurchaseStore } from "@/stores/postPurchaseStore";
import { useStudioStore } from "@/stores/studioStore";

const U = theme.umber;

/**
 * v3 — "plan rows with the charge" (5B, owner's pick, 2026-10-10).
 *
 * <p>Only the visual layer moved. The picture now runs full-bleed under the
 * status bar (the user's own after on FIRST_RESULT, their before as an inset
 * thumbnail) with the headline sitting on it; each plan row says what Apple
 * will charge TODAY and, under an offer, the regular price it renews at; the
 * gold button repeats today's charge. Purchase, restore, telemetry, intro
 * eligibility and the credits-exhausted pack are the code that was already
 * running. The X is pinned over the screen so it never scrolls away.
 */

/**
 * First-open paywall (2026-08-31).
 *
 * <p>Replaces the welcome bonus. Until now a new account arrived with 10
 * credits and a 7-day top-tier trial and never met a price; from here it meets
 * one immediately and, if it declines, lands on the plain FREE tier fed by the
 * daily drip.
 *
 * <p><b>Dismissible on purpose.</b> The reference designs for this pattern come
 * in two flavours and only one of them is safe: a wall the user cannot pass,
 * and a storefront they can walk past. With no ratings in most storefronts yet,
 * a wall converts poorly AND costs the install; the X keeps the downside to a
 * skipped screen. There is also no countdown here — Apple's 2026 review notes
 * call out fake urgency explicitly, and a timer that resets on relaunch is the
 * canonical example.
 *
 * <p>Every branch reports to {@code /api/telemetry/paywall}. DISMISSED matters
 * as much as PURCHASED: without it the conversion rate has no denominator.
 */

// Legal pages live on the marketing site, not in the app — same source the
// consent sheet already links to, so there is one copy to keep current.
const TERMS_URL = "https://roomframeai.com/terms";
const PRIVACY_URL = "https://roomframeai.com/privacy";

/**
 * Pro, weekly or yearly (4.3.0; owner, 16 Dec 2026).
 *
 * <p>The monthly plan is no longer sold: weekly ($7.99, with a 3-day free trial once App Store
 * Connect carries it) and a new yearly ($39.99, credits every month). Both rows are the same Pro.
 * The server lists the yearly plan only for 4.3.0 and later; where it is not listed the row is not
 * drawn. A subscriber still on the monthly plan sees their plan named in the headline and may move
 * to either row — nothing here sells monthly again.
 */
const PLAN_WEEKLY = "PRO_V2_WEEKLY";
const PLAN_YEARLY = "PRO_V2_YEARLY";

/**
 * Where the paywall was opened from — stored as {@code paywall_events.source}
 * so each placement's SHOWN→PURCHASED can be read on its own.
 *
 * <p>Until 1.4.5 every SHOWN was ONBOARDING: the wall stood at first open. The
 * log for that placement was unambiguous — all 16 taps on "buy" came from
 * people who had generated nothing yet, a median ~10 s after the screen
 * appeared, and every one of them backed out at Apple's sheet; three then went
 * and rendered twice. The offer now waits for the first result (the user's own
 * room is the hero) and for the moment the wallet runs dry.
 */
const SOURCE_ONBOARDING = "ONBOARDING";
const SOURCE_FIRST_RESULT = "FIRST_RESULT";
const SOURCE_CREDITS_EXHAUSTED = "CREDITS_EXHAUSTED";
/** Return visit of a free user who already met the first-result offer. */
const SOURCE_APP_OPEN = "APP_OPEN";
/** The locked "Bring it to life" button on a result (1.7.1: Base or Pro). */
const SOURCE_RESULT_VIDEO = "RESULT_VIDEO";
/**
 * The "Remove watermark" pill on a result (4.0.0). The server's rule is that a
 * payer never sees a watermark — any credit pack ever bought counts, not only
 * a plan — so the smallest thing on this screen already buys what was asked for.
 */
const SOURCE_WATERMARK = "WATERMARK";
/** A Pro-only tool the user reached for: Style Transfer or Outdoor Design. */
const PRO_TOOL_SOURCES = new Set(["RESULT_STYLE", "FEATURE_TILE"]);

/** The low-commitment step: one pack, bought once. */
const EXHAUSTED_PACK_CODE = "CREDITS_20";
/** The selection value of the pack row — never a plan code. */
const SELECT_PACK = "PACK";
/**
 * Placements where a FREE user is offered the pack first (3.1.0; owner, 30 Nov).
 *
 * <p>In the 99 days to 30 Nov there were 9 subscriptions and no renewing subscriber:
 * people use the app for a room or two, and a weekly plan is the wrong size of decision
 * for that — one bought a week and cancelled thirty minutes later. So after the first
 * design, and when the wallet runs dry, the one-off pack leads and comes selected; Pro
 * stays on the same screen, one tap below. Subscribers never see this arrangement.
 */
const PACK_FIRST_SOURCES = new Set([SOURCE_FIRST_RESULT, SOURCE_CREDITS_EXHAUSTED, SOURCE_WATERMARK, "LOCKED_PREVIEW"]);
/**
 * Placements where a pack would NOT buy what was reached for (4.2): the Pro-only tools and the
 * room video are opened by a plan, not by credits, so the pack is not offered beside them.
 * Everywhere else a free user finds the one-off pack on the screen — leading at the
 * PACK_FIRST placements, as the third row at the rest (owner, 8 Dec).
 */
const PLAN_ONLY_SOURCES = new Set(["RESULT_STYLE", "FEATURE_TILE", SOURCE_RESULT_VIDEO]);
/** Placements that arrive with the user's own design, shown before and after as the hero. */
const OWN_PAIR_SOURCES = new Set([SOURCE_FIRST_RESULT, SOURCE_WATERMARK]);

/** The app's own sample room — the hero when the moment has no photo of its own. */
// The owner's own Empty Room render from the phone (2026-10-05, Sonnet 5.5 + Nano Banana 2): the empty
// room is the Empty Room card's "before", the after is that job's output.
const SAMPLE_BEFORE = require("@/assets/features/empty_before.jpg");
const SAMPLE_AFTER = require("@/assets/features/paywall_after.jpg");

/** How long a pending eligibility answer may hold the Pro price back. */
const INTRO_WAIT_MS = 1200;

export default function PaywallScreen() {
    const { t, i18n } = useTranslation();
    const plans = useSubscriptionStore((s) => s.plans);
    const fetchPlans = useSubscriptionStore((s) => s.fetchPlans);
    const fetchSubscription = useSubscriptionStore((s) => s.fetchSubscription);
    const subscription = useSubscriptionStore((s) => s.subscription);
    const storePrices = useStorePricesStore((s) => s.prices);
    const packs = useCreditPacksStore((s) => s.packs);
    const fetchPacks = useCreditPacksStore((s) => s.fetchPacks);
    const purchasePack = useCreditPacksStore((s) => s.purchase);
    const fetchBalance = useCreditStore((s) => s.fetchBalance);
    // 4.3.0 (owner 12 Dec, "kredi = tasarım"): a pack says how many designs it is. Replaces the 26 Sep
    // "no ≈ designs" rule — since V212 every design is the same price, so the number is exact, not "≈".
    const designCredits = useCreditStore((s) => s.designCredits);
    const authHeaders = useAuthHeaders();
    const storeStatus = useStorePricesStore((s) => s.status);
    // The photo the user was about to redesign when the wallet ran dry — the
    // out-of-credits hero shows it, so the screen is about THEIR room.
    const pendingPhoto = useStudioStore((s) => s.photo?.uri ?? null);

    const params = useLocalSearchParams<{ source?: string; beforeUrl?: string; afterUrl?: string; resume?: string; clean?: string; style?: string }>();
    // The style the user tapped under their design before the wallet ran dry (4.2.0).
    const wantedStyle = useCatalogStore((s) =>
        typeof params.style === "string" ? s.designStyles.find((d) => d.code === params.style) ?? null : null);
    const source = (typeof params.source === "string" && params.source ? params.source : SOURCE_ONBOARDING).toUpperCase();
    // The task a purchase should hand back to. Usually the placement itself;
    // the video button opens the credits placement but wants its video back.
    const resumeKey = (typeof params.resume === "string" && params.resume ? params.resume : source).toUpperCase();
    // The user's own room, when the caller has one to show. Presigned "after"
    // URLs must travel without headers; the "before" proxy needs the token.
    const ownAfter = typeof params.afterUrl === "string" && params.afterUrl ? params.afterUrl : null;
    const ownBefore = typeof params.beforeUrl === "string" && params.beforeUrl ? params.beforeUrl : null;
    // WATERMARK only: the design on screen has a clean copy a purchase reveals. Anything but an
    // explicit "1" is a no — a design made before 4.0.0 has none, and the headline must not
    // promise that THIS picture will change when only the next ones will.
    const cleanPromised = params.clean === "1";

    // Out of credits (2.6.1, owner 20 Oct): the hero is the user's LAST finished design — the room
    // they just made, before and after — fetched here because Generate opens this screen with no
    // picture of its own. 44 people saw the old "out of credits" screen in 14 days and none picked
    // a plan; a screen about their own room is the one argument we have. Falls back to the photo
    // they were about to redesign, then to the Pro tools.
    // 3.0.0 (owner, 20 Oct: "paywall ekranı da out of credits gibi çarpıcı olsun"): every placement
    // that has no picture of its own now shows the user's own last design the same way — the
    // credit pill, the app-open offer, Settings. A locked-tool placement keeps that tool's pair.
    const [lastOwn, setLastOwn] = useState<{ before: string; after: string } | null>(null);
    useEffect(() => {
        if (ownAfter || PRO_TOOL_SOURCES.has(source) || source === SOURCE_RESULT_VIDEO) return;
        let cancelled = false;
        listJobs(0, 10).then((page) => {
            const done = page.content.find((j) => j.status === "COMPLETED" && j.outputs?.length && j.inputFile?.id);
            if (!cancelled && done) setLastOwn({ before: getFileDownloadUrl(done.inputFile.id), after: done.outputs[0].url });
        }).catch(() => {});
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [source]);

    // What the user tapped; null until they do. The default is worked out below, once the store has
    // said whether this Apple ID may take the trial (4.3.0): weekly when it may, yearly otherwise.
    const [picked, setPicked] = useState<string | null>(null);
    const trial = useTrialState();

    // How long the paywall actually held someone, and whether they touched it
    // at all. The server already records SHOWN and DISMISSED — what it cannot
    // record is that 43 of the 46 people who saw the first-result paywall were
    // gone in seconds without ever picking a plan. That is the number that
    // decides whether this screen needs different copy or a different moment.
    const openedAt = useRef(Date.now());
    const touchedAPlan = useRef(false);
    const outcome = useRef<"dismissed" | "purchased">("dismissed");
    const reported = useRef(false);

    // Reported from teardown, not from leave(): restore, the hardware back
    // gesture and a swipe all exit without passing through it, and a dwell
    // number that silently drops whole exit routes is worse than none.
    useEffect(() => () => {
        if (reported.current) return;
        reported.current = true;
        track("paywall_viewed", {
            source,
            style: typeof params.style === "string" ? params.style : null,
            seconds: Math.round((Date.now() - openedAt.current) / 1000),
            touched_a_plan: touchedAPlan.current,
            outcome: outcome.current,
        });
    }, []);
    const [busy, setBusy] = useState(false);
    /** 3.0.0: Apple has taken the payment and the server is settling it — the screen says so. */
    const [confirming, setConfirming] = useState(false);

    // The hero takes what the screen can spare. The rule for redesigned
    // screens is "fits 393x852 without scrolling"; v3's full-bleed picture
    // includes the status bar, so ~39% of the height is 330pt on a 390x844
    // phone and leaves both plan rows, the button and the terms in view. Never
    // below 220pt — an SE scrolls the picture, never the button.
    const insets = useSafeAreaInsets();
    const heroHeight = Math.round(Math.min(450, Math.max(220, Dimensions.get("window").height * 0.46)));
    const reduceMotion = useReduceMotion();

    useEffect(() => {
        if (!plans) fetchPlans().catch(() => {});
        if (!PLAN_ONLY_SOURCES.has(source) && packs.length === 0) fetchPacks().catch(() => {});
        // Idempotent. A boot that raced an offline window left the map empty,
        // and this screen is the one place a missing local price costs a sale.
        useStorePricesStore.getState().hydrate().catch(() => {});
        recordPaywallEvent("SHOWN", { source });
        // No "already seen" flag any more. It was the wrong question: a flag
        // asks "have we shown this before", and the answer we actually want is
        // "does this person pay us" — which app/index.tsx now asks on every
        // launch. Worse, that flag lived in the Keychain, so it survived app
        // deletion and silenced the paywall for reinstalls too.
    }, []);

    const weekly = useMemo(() => plans?.find((p) => p.code === PLAN_WEEKLY), [plans]);
    const yearly = useMemo(() => plans?.find((p) => p.code === PLAN_YEARLY), [plans]);

    /**
     * Never sell someone what they already own.
     *
     * <p>The out-of-credits placement can open for a PAYING subscriber — a PRO
     * week is 100 credits and they are spendable in an afternoon. Before this,
     * that user was shown "Subscribe · $8.99" for the plan they were already
     * on, and Apple answered the tap with "You're currently subscribed to
     * this": a dead end at the exact moment they wanted to keep working.
     *
     * <p>So the offer is filtered to tiers strictly ABOVE the current one. A
     * free user still sees both plans, a Base subscriber sees only the Pro
     * upgrade, and a Pro subscriber sees no subscription at all — for them the
     * honest answer is the one-time pack plus the date their weekly credits
     * come back, which is what {@link reloadNote} says.
     */
    const currentRank = tierRank(subscription?.planCode);
    const currentCode = subscription?.planCode ?? null;
    const subscribed = currentRank > 0;

    /**
     * Bir plan satın ALINABİLİR mi.
     *
     * <p>İki şey satılamaz: zaten üstünde olunan tam SKU, ve daha alt bir
     * kademe. Aradaki üçüncü hâl kasten satılabilir bırakıldı — aynı kademede
     * haftalıktan yıllığa geçmek gerçek bir satın alma ve %30 ucuz; onu
     * kapatmak aboneye kendi yükseltme yolunu gizlemek olurdu.
     */
    const buyable = (code: string) =>
        code !== currentCode && tierRank(code) >= currentRank;

    const offersWeekly = !!weekly && buyable(PLAN_WEEKLY);
    const offersYearly = !!yearly && buyable(PLAN_YEARLY);

    /**
     * 🔴 The weekly row is ALWAYS drawn — for sale or not. A row that cannot be bought is dimmed and
     * says which plan the user is on. The yearly row is drawn wherever the server lists the plan.
     */
    const anythingToBuy = !plans || offersWeekly || offersYearly;

    /**
     * What the store attaches to the weekly plan (4.3.0): a FREE TRIAL (price 0 — three days, as App
     * Store Connect has it) or the paid first week it replaces. Read from StoreKit, never assumed:
     * with neither configured the row is a plan and a price, as it always was.
     *
     * <p>Shown only when THIS Apple ID may take it — Apple gives an introductory offer once per
     * subscription group. Until the eligibility answer arrives the regular price is shown, never the
     * other way round: a trial we cannot honour at Apple's sheet is the one thing this screen must
     * not promise.
     */
    const weeklyOffer = weekly?.appleProductId ? storePrices[weekly.appleProductId]?.intro ?? null : null;
    const weeklyTrial = isFreeTrial(weeklyOffer) ? weeklyOffer : null;
    const weeklyIntro = !weeklyTrial && weeklyOffer && weeklyOffer.price > 0 && weeklyOffer.cycles === 1
        && ((weeklyOffer.periodUnit === "WEEK" && weeklyOffer.periodUnits === 1)
            || (weeklyOffer.periodUnit === "DAY" && weeklyOffer.periodUnits === 7))
        ? weeklyOffer : null;
    const weeklyAnyOffer = weeklyTrial ?? weeklyIntro;
    const [introEligible, setIntroEligible] = useState<Record<string, boolean> | null>(null);
    const [introWaitOver, setIntroWaitOver] = useState(false);
    useEffect(() => {
        const id = weeklyAnyOffer ? weekly?.appleProductId : null;
        if (!id || subscribed) {
            setIntroEligible({});
            return;
        }
        let cancelled = false;
        // The price waits for the answer — briefly; after the wait the regular
        // price stands and a late "eligible" still upgrades it (StoreKit applies
        // the offer at the sheet either way, so under-promising is safe).
        const timer = setTimeout(() => { if (!cancelled) setIntroWaitOver(true); }, INTRO_WAIT_MS);
        iap.fetchIntroEligibility([id])
            .then((m) => { if (!cancelled) setIntroEligible(m); })
            .catch(() => { if (!cancelled) setIntroEligible({}); });
        return () => { cancelled = true; clearTimeout(timer); };
    }, [weeklyAnyOffer?.priceString, weeklyAnyOffer?.price, weekly?.appleProductId, subscribed]);
    const weeklyEligible = !!weekly?.appleProductId && introEligible?.[weekly.appleProductId] === true && offersWeekly;
    const weeklyTrialShown = !!weeklyTrial && weeklyEligible;
    const weeklyIntroShown = !!weeklyIntro && weeklyEligible;
    const introPending = !!weeklyAnyOffer && introEligible === null && !introWaitOver
        && !subscribed && anythingToBuy;
    /**
     * The trial leads the screen for whoever may take it: the weekly row comes selected and the
     * one-off pack steps down to the last row. Held while the answer is on its way too, so the rows
     * do not change places under the thumb for the usual case (a new Apple ID is eligible).
     */
    const trialLeads = weeklyTrialShown || (!!weeklyTrial && introPending);

    const exhaustedPack = !PLAN_ONLY_SOURCES.has(source)
        ? packs.find((p) => p.code === EXHAUSTED_PACK_CODE) ?? null
        : null;
    const packsLoading = useCreditPacksStore((s) => s.loading);
    /**
     * The pack leads for a free user at these placements. While the catalogue is on its
     * way the row is drawn with a price skeleton; if it never arrives (offline, pack
     * retired) the row is not drawn and the screen is the plan screen it always was.
     * 4.3.0: someone inside a trial is offered it as a row as well — until the trial converts, a
     * pack is the one thing that gives them credits at once.
     */
    const packsFailed = useCreditPacksStore((s) => !!s.error);
    const packOffered = (!subscribed || trial.inTrial) && !PLAN_ONLY_SOURCES.has(source)
        && (!!exhaustedPack || (!packsFailed && (packsLoading || packs.length === 0)));
    const packFirst = packOffered && PACK_FIRST_SOURCES.has(source) && !trialLeads;

    // The default (owner, 16 Dec): weekly for whoever may take the trial, yearly otherwise; where
    // the one-off pack leads, the pack. A tap overrides it and stays.
    const selected = picked ?? (trialLeads ? PLAN_WEEKLY : packFirst ? SELECT_PACK : PLAN_YEARLY);
    const packSelected = packOffered && selected === SELECT_PACK;

    // Seçim, gerçekten satın alınabilir olanın içinde kalmalı.
    const planSelected = selected === SELECT_PACK ? (trialLeads ? PLAN_WEEKLY : PLAN_YEARLY) : selected;
    const effectiveSelected = packSelected
        ? SELECT_PACK
        : offersWeekly && offersYearly
            ? planSelected
            : offersYearly ? PLAN_YEARLY : PLAN_WEEKLY;
    const chosen = packSelected
        ? undefined
        : effectiveSelected === PLAN_WEEKLY
            ? (offersWeekly ? weekly : undefined)
            : (offersYearly ? yearly : undefined);

    /** When the subscriber's own weekly allocation comes back. */
    const reloadNote = useMemo(() => {
        if (!subscription?.currentPeriodEnd) return null;
        const diffMs = new Date(subscription.currentPeriodEnd).getTime() - Date.now();
        const days = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
        if (days === 0) return t("paywall.reload_today");
        if (days === 1) return t("paywall.reload_tomorrow");
        return t("paywall.reload_in_days", { days });
    }, [subscription?.currentPeriodEnd, t]);

    const priceOf = (plan?: PlanResponse) =>
        plan ? formatProductPrice(storePrices, plan.appleProductId, plan.priceCents, plan.currency) : "—";

    const priceOfPack = (pack: NonNullable<typeof exhaustedPack>) =>
        formatProductPrice(storePrices, pack.appleProductId, pack.priceCents, pack.currency);

    /**
     * Opened as the first screen, the app is behind the paywall: replace.
     * Opened from inside the app (a result, an empty wallet), the screen the
     * user was on is exactly where they should land: go back.
     */
    const exit = () => {
        // Opened as the first screen of the session (launch gate) there is
        // nothing behind this to go back to; opened from inside the app, the
        // screen the user was on is exactly where they should land.
        if (source === SOURCE_ONBOARDING || source === SOURCE_APP_OPEN) {
            router.replace("/(tabs)/studio");
        } else {
            router.back();
        }
    };

    const leave = async (event: "DISMISSED" | "PURCHASED", planCode?: string) => {
        if (event === "PURCHASED") {
            outcome.current = "purchased";
            // With its evidence (timing, device state), the way a failure has it.
            await reportPurchaseSuccess({ source, planCode });
            // 2.0.0: the purchase no longer just closes the screen. The
            // welcome screen says what was bought and sends the person back
            // into the task that opened this paywall; the post-purchase store
            // keeps every other ask quiet while they do it. Replace, not push:
            // "back" from there must land where the paywall was opened.
            usePostPurchaseStore.getState().begin(resumeKey, planCode ?? null);
            router.replace({ pathname: "/plan-welcome", params: { source, plan: planCode ?? "" } } as never);
            return;
        }
        await recordPaywallEvent(event, { source, planCode });
        exit();
    };

    const chosenIntro = effectiveSelected === PLAN_WEEKLY
        ? (weeklyTrialShown ? weeklyTrial : weeklyIntroShown ? weeklyIntro : null)
        : null;
    const chosenTrial = isFreeTrial(chosenIntro) ? chosenIntro : null;

    const handlePack = async () => {
        if (!exhaustedPack || busy) return;
        setBusy(true);
        await recordPaywallEvent("PURCHASE_STARTED", { source, planCode: exhaustedPack.code });
        try {
            const result = await purchasePack(exhaustedPack.code);
            // The wallet changed server-side; the studio's affordability gate
            // reads the store, so refresh before handing the user back to it.
            await fetchBalance().catch(() => {});
            if ((result as { pending?: boolean } | undefined)?.pending) {
                await recordPaywallEvent("PURCHASE_PENDING", { source, planCode: exhaustedPack.code });
                Alert.alert(t("paywall.pending_title"), t("paywall.pending_body"));
                exit();
                return;
            }
            await leave("PURCHASED", exhaustedPack.code);
        } catch (e) {
            // One classifier for all four purchase entry points — see
            // services/purchaseOutcome.ts for why this is not four catch blocks.
            const result = await reportPurchaseOutcome(e, {
                source, planCode: exhaustedPack.code,
            });
            if (!result.cancelled) {
                // A cause the user can act on gets its own words; the rest
                // keeps the screen's generic message.
                const named = purchaseAlertKeys(result);
                Alert.alert(
                    t(named?.title ?? "paywall.purchase_failed_title"),
                    t(named?.body ?? "paywall.purchase_failed"),
                );
            }
        } finally {
            setBusy(false);
        }
    };

    const handleContinue = async () => {
        const plan = chosen;
        if (!plan || busy) return;

        setBusy(true);
        await recordPaywallEvent("PURCHASE_STARTED", { source, planCode: plan.code });
        let paid = false;
        try {
            // Apple's sheet is up until this resolves; from then on Apple has the money and the
            // overlay says the payment is being confirmed while the server settles it (3.0.0).
            const result = await iap.purchaseSubscription(plan.code, plan.appleProductId,
                () => { paid = true; setConfirming(true); });
            await fetchSubscription().catch(() => {});
            await fetchBalance().catch(() => {});
            setConfirming(false);
            if ((result as { settled?: boolean }).settled === false) {
                // 🔴 Never "purchased" before the server has the plan on (21 Oct: the screen said
                // purchased while the account stayed FREE with 0 credits). Honest words instead;
                // the foreground reconciler finishes the job and the user is never charged twice.
                await recordPaywallEvent("PURCHASE_PENDING", {
                    source, planCode: plan.code,
                    failureCode: (result as { reason?: string }).reason ?? null,
                });
                Alert.alert(t("paywall.pending_title"), t("paywall.pending_body"));
                exit();
                return;
            }
            await leave("PURCHASED", plan.code);
        } catch (e) {
            setConfirming(false);
            if (paid) {
                // Apple took the payment and something of ours threw: still not a failure.
                await recordPaywallEvent("PURCHASE_PENDING", { source, planCode: plan.code, failureCode: "CLIENT_ERROR" });
                Alert.alert(t("paywall.pending_title"), t("paywall.pending_body"));
                exit();
                return;
            }
            // Cancelling the Apple sheet is not a failure and must not be
            // reported as one — it would inflate the FAILED bucket with people
            // who simply changed their mind at the last step. The classifier
            // makes that call now, identically for every screen.
            const result = await reportPurchaseOutcome(e, {
                source, planCode: plan.code,
            });
            if (!result.cancelled) {
                const named = purchaseAlertKeys(result);
                Alert.alert(
                    t(named?.title ?? "paywall.purchase_failed_title"),
                    t(named?.body ?? "paywall.purchase_failed"),
                );
            }
        } finally {
            setBusy(false);
        }
    };

    const handleRestore = async () => {
        if (busy) return;
        setBusy(true);
        try {
            await iap.restorePurchases();
            await fetchSubscription().catch(() => {});
            // Restoring nothing is not an error, but it is not success either.
            // The call resolves either way (in dummy mode it cannot even fail),
            // so the only honest signal is whether a paid plan actually arrived.
            // Navigating on the call alone dismissed the paywall for users who
            // had nothing to restore — they left thinking it had worked.
            const restored = useSubscriptionStore.getState().subscription?.planCode;
            if (restored && planTier(restored) !== "FREE") {
                await recordPaywallEvent("PURCHASED", { source, planCode: restored });
                await fetchBalance().catch(() => {});
                exit();
            } else {
                Alert.alert(t("paywall.restore_none_title"), t("paywall.restore_none"));
            }
        } catch {
            Alert.alert(t("paywall.restore_failed_title"), t("paywall.restore_failed"));
        } finally {
            setBusy(false);
        }
    };

    /**
     * Umber paywall, 2.0.0.
     *
     * <p><b>What changed from 19 September.</b> The rows stay plain — a plan
     * and its price (owner, 26 Sep: no credit counts, no "≈ designs", no
     * feature lists). What changed is the top of the screen: the two Pro
     * photographs stay where someone reached for a Pro tool; everywhere else
     * it is the moment that opened the paywall — their first result, the
     * room they were about to redesign, the design they wanted to bring to
     * life.
     *
     * <p><b>Apple 3.1.2.</b> Renewal terms are on screen whenever a
     * subscription can be bought — price, period, auto-renewal, how to cancel —
     * not only under a trial. Restore is a labelled control (it used to hide
     * behind a footnote that never said "restore"), and Terms and Privacy are
     * links; both URLs were defined in this file and never rendered.
     *
     * <p>🔴 The purchase path — handleContinue, handlePack, handleRestore, the
     * telemetry and the outcome classifier — is the code that was already
     * running. What happens after a successful purchase (the welcome screen)
     * and what the screen shows are what changed.
     */
    const pricesLoading = !plans || storeStatus === "idle" || storeStatus === "loading";
    const weeklyPrice = pricesLoading ? null : priceOf(weekly);
    const yearlyPrice = pricesLoading ? null : priceOf(yearly);

    /** A price as a number, and whether it came from the store (same currency) or the backend (USD). */
    const numericPrice = (plan?: PlanResponse) => {
        if (!plan) return null;
        const sp = plan.appleProductId ? storePrices[plan.appleProductId] : undefined;
        if (sp && sp.price > 0) return { value: sp.price, store: true };
        return plan.priceCents > 0 ? { value: plan.priceCents / 100, store: false } : null;
    };

    /** What a year costs against 52 weeks of weekly, from this storefront's own prices — rounded down. */
    const yearlySaving = (() => {
        const w = numericPrice(weekly);
        const y = numericPrice(yearly);
        if (!w || !y || w.store !== y.store) return null;
        const pct = Math.floor((1 - y.value / (w.value * 52)) * 100);
        return pct >= 5 ? pct : null;
    })();

    /** The yearly price as a week of it, in the storefront's own currency. Null when it cannot be said. */
    const yearlyPerWeek = (() => {
        const sp = yearly?.appleProductId ? storePrices[yearly.appleProductId] : undefined;
        if (!sp || !(sp.price > 0)) return null;
        if (sp.pricePerWeekString) return sp.pricePerWeekString;
        try {
            return new Intl.NumberFormat(i18n.language, { style: "currency", currency: sp.currencyCode }).format(sp.price / 52);
        } catch {
            return null;
        }
    })();

    /** "19 December" — the day a trial started now is first charged, in the user's language. */
    const trialChargeDate = (() => {
        if (!weeklyTrial) return null;
        const end = trialEndFrom(weeklyTrial);
        try {
            return end.toLocaleDateString(i18n.language, { day: "numeric", month: "long" });
        } catch {
            return end.toDateString();
        }
    })();

    /** "−25%": a first-period offer against the same product's regular price. */
    const introPctOf = (plan: PlanResponse | undefined, intro: typeof weeklyIntro) => {
        if (!intro || !plan?.appleProductId) return null;
        const regular = storePrices[plan.appleProductId]?.price;
        if (!regular || !(intro.price > 0)) return null;
        const pct = Math.floor((1 - intro.price / regular) * 100);
        return pct >= 5 ? pct : null;
    };
    const introBadge = (plan: PlanResponse | undefined, intro: typeof weeklyIntro) => {
        if (isFreeTrial(intro)) return t("paywall.trial_badge", { days: trialDays(intro) });
        const pct = introPctOf(plan, intro);
        return pct != null ? t("paywall.intro_badge", { pct }) : t("paywall.intro_badge_plain");
    };

    // ── The moment that opened the screen ────────────────────────────
    // 4.2 (owner, 8 Dec): where the screen has no design of the user's own to show, the picture is
    // always our Empty Room work — the empty room as the "before", furnished as the hero. The open
    // season's pair (build 117) no longer takes this place.
    const proTools: PaywallHeroSpec = { kind: "pair", before: SAMPLE_BEFORE, after: SAMPLE_AFTER };
    const hero: PaywallHeroSpec = (() => {
        if (PRO_TOOL_SOURCES.has(source)) return proTools;
        if (OWN_PAIR_SOURCES.has(source) && ownAfter) {
            return ownBefore
                ? { kind: "pair", before: { uri: ownBefore, headers: authHeaders }, after: { uri: ownAfter } }
                : { kind: "photo", image: { uri: ownAfter }, chip: t("result.after"), icon: "sparkles-outline" };
        }
        if (source === SOURCE_RESULT_VIDEO || (source === SOURCE_CREDITS_EXHAUSTED && ownAfter)) {
            return {
                kind: "photo", image: ownAfter ? { uri: ownAfter } : SAMPLE_AFTER,
                chip: t("paywall.chip_video"), icon: "videocam",
            };
        }
        if (lastOwn && source !== SOURCE_FIRST_RESULT) {
            return { kind: "pair", before: { uri: lastOwn.before, headers: authHeaders }, after: { uri: lastOwn.after } };
        }
        if (source === SOURCE_CREDITS_EXHAUSTED && pendingPhoto) {
            return { kind: "photo", image: { uri: pendingPhoto }, chip: t("paywall.chip_your_room"), icon: "image-outline" };
        }
        return proTools;
    })();

    /**
     * v3: "This was one room." only where it is literally true — the first
     * result, with the user's own design as the picture. On the sample room it
     * would be a claim about someone else's room, so every other placement
     * keeps the headline it already had (and its line becomes the value line).
     */
    const headline: { title: string; sub: string | null } = (() => {
        if (!subscribed && source === SOURCE_FIRST_RESULT && ownAfter) {
            return { title: t("paywall.hero_one_room_title"), sub: t(packFirst ? "paywall.pack_first_sub" : "paywall.value_line") };
        }
        if (!subscribed && source === SOURCE_WATERMARK) {
            return {
                title: t("paywall.hero_watermark_title"),
                sub: t(cleanPromised ? "paywall.hero_watermark_sub" : "paywall.hero_watermark_sub_new"),
            };
        }
        if (subscribed) {
            return {
                title: source === SOURCE_CREDITS_EXHAUSTED
                    ? t("paywall.title_out_of_credits")
                    : t("paywall.current_plan_title", { plan: subscription?.planName ?? "" }),
                sub: reloadNote,
            };
        }
        if (PRO_TOOL_SOURCES.has(source)) return { title: t("paywall.hero_default_title"), sub: t("paywall.hero_default_sub") };
        if (source === SOURCE_FIRST_RESULT) return { title: t("paywall.hero_first_title"), sub: t(packFirst ? "paywall.pack_first_sub" : "paywall.hero_first_sub") };
        if (source === SOURCE_RESULT_VIDEO) return { title: t("paywall.hero_video_title"), sub: t("paywall.hero_video_sub") };
        if (source === SOURCE_CREDITS_EXHAUSTED) {
            // Their own last design on screen: one sentence about the next one, not about credits.
            if (lastOwn && wantedStyle) {
                return {
                    title: t("paywall.hero_style_title", { style: catalogName(t, "style", wantedStyle) }),
                    sub: t(packFirst ? "paywall.pack_first_sub" : "paywall.hero_next_sub"),
                };
            }
            if (lastOwn) return { title: t("paywall.hero_next_title"), sub: t(packFirst ? "paywall.pack_first_sub" : "paywall.hero_next_sub") };
            return hero.kind === "photo" && !ownAfter
                ? { title: t("paywall.hero_room_title"), sub: t(packFirst ? "paywall.pack_first_sub" : "paywall.hero_room_sub") }
                : { title: t("paywall.title_out_of_credits"), sub: t(packFirst ? "paywall.pack_first_sub" : "paywall.hero_exhausted_sub") };
        }
        // Their own last design on screen (3.0.0): the next-room sentence, as on out-of-credits.
        if (lastOwn) return { title: t("paywall.hero_next_title"), sub: t("paywall.hero_default_sub") };
        return { title: t("paywall.hero_default_title"), sub: t("paywall.hero_default_sub") };
    })();

    // ── Money lines ──────────────────────────────────────────────────
    const packPrice = exhaustedPack ? priceOfPack(exhaustedPack) : null;
    const chosenPrice = packSelected
        ? packPrice
        : !chosen || pricesLoading
            ? null
            : chosenIntro ? chosenIntro.priceString : priceOf(chosen);
    const renewal = (() => {
        // A pack is bought once: say so where the renewal terms would be (nothing renews).
        if (packSelected) return exhaustedPack ? t("paywall.pack_terms") : null;
        if (!anythingToBuy || !chosen || pricesLoading || introPending || chosenTrial) return null;
        if (effectiveSelected === PLAN_YEARLY) return t("paywall.renewal_year", { price: priceOf(chosen) });
        if (chosenIntro) {
            return t("paywall.renewal_intro_week", { intro: chosenIntro.priceString, price: priceOf(chosen) });
        }
        return t("paywall.renewal_week", { price: priceOf(chosen) });
    })();
    /**
     * Under a trial the terms lead with the one thing people are caught out by elsewhere: the day
     * the first charge happens, and that cancelling before it costs nothing (owner, 16 Dec).
     */
    const trialNote = chosenTrial && chosen && !pricesLoading && !introPending && trialChargeDate
        ? {
            lead: t("paywall.trial_charge_line", { price: priceOf(chosen), date: trialChargeDate }),
            rest: t("paywall.trial_terms", { price: priceOf(chosen), date: trialChargeDate }),
        }
        : null;

    const ctaLabel = packSelected
        ? t("paywall.pack_get", { credits: exhaustedPack?.credits ?? "" }).trim()
        : !anythingToBuy ? t("profile.buy_credits")
            : chosenTrial ? t("paywall.trial_cta_short", { days: trialDays(chosenTrial) })
                : t("paywall.start_pro");

    const rowA11y = (tier: string, price: string | null, period: string) =>
        [tier, price ? `${price}${period}` : null].filter(Boolean).join(", ");

    const weeklyShownOffer = weeklyTrialShown ? weeklyTrial : weeklyIntroShown ? weeklyIntro : null;
    const weeklyRowPrice = introPending ? null : weeklyShownOffer ? weeklyShownOffer.priceString : weeklyPrice;
    const weeklyRowPeriod = weeklyTrialShown ? t("paywall.today") : weeklyIntroShown ? t("paywall.first_week") : t("paywall.per_week");
    const ctaDisabled = packSelected ? busy || !exhaustedPack : anythingToBuy ? busy || !chosen : false;
    const ctaPrice = packSelected ? chosenPrice : anythingToBuy && chosenPrice && !introPending ? chosenPrice : null;

    const packDesigns = designsFor(exhaustedPack?.credits, designCredits);
    const packLabel = exhaustedPack
        ? packDesigns > 0
            ? t("paywall.pack_row_designs", { credits: exhaustedPack.credits, count: packDesigns })
            : t("paywall.pack_row", { credits: exhaustedPack.credits })
        : t("profile.buy_credits");

    const packRow = (
                        <PaywallPlanRow
                            label={packLabel}
                            price={packPrice}
                            period={t("paywall.one_time")}
                            then={null}
                            badge={t("paywall.no_subscription")}
                            selected={packSelected}
                            current={false}
                            locked={false}
                            currentLabel={t("plans.current_plan")}
                            a11yLabel={rowA11y(
                                packLabel,
                                packPrice, ` ${t("paywall.one_time")}`)}
                            reduceMotion={reduceMotion}
                            onPress={() => {
                                touchedAPlan.current = true;
                                setPicked(SELECT_PACK);
                                recordPaywallEvent("PLAN_SELECTED", { source, planCode: EXHAUSTED_PACK_CODE });
                            }}
                        />
    );

    return (
        <View style={{ flex: 1, backgroundColor: U.ground }}>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingBottom: 14 }}
                showsVerticalScrollIndicator={false}
                bounces={false}
            >
                <PaywallHero
                    spec={hero}
                    height={heroHeight}
                    topInset={insets.top}
                    // The product's name, not copy — same as the "Roomframe"
                    // lockup this screen always drew untranslated.
                    kicker={packFirst ? "Roomframe AI" : "Roomframe Pro"}
                    title={headline.title}
                    beforeLabel={t("result.before")}
                    reduceMotion={reduceMotion}
                    quietTitle
                />

                <View style={{ paddingHorizontal: theme.v2Layout.gutterWide, paddingTop: 8, gap: 10 }}>
                    {headline.sub ? (
                        <Text style={{ fontFamily: "Inter", fontSize: 13.5, lineHeight: 19, color: U.inkMuted, marginBottom: 6 }}>
                            {headline.sub}
                        </Text>
                    ) : null}

                    {/* 3.1.0: the one-off pack leads for a free user after the first design and on
                        an empty wallet. Same row as a plan — a thing and what it charges today. */}
                    {packFirst ? packRow : null}

                    {/* İki satır: aynı Pro, iki dönem — her biri BUGÜN ne çekileceğini söylüyor.
                        Haftalık, deneme hakkı olana "3 gün ücretsiz" ve sonraki fiyatı gösterir. */}
                    <PaywallPlanRow
                        label={`Pro ${t("paywall.weekly")}`}
                        price={weeklyRowPrice}
                        period={weeklyRowPeriod}
                        then={weeklyShownOffer && weeklyPrice ? t("paywall.then_price_week", { price: weeklyPrice }) : null}
                        badge={weeklyShownOffer ? introBadge(weekly, weeklyShownOffer) : null}
                        selected={offersWeekly && effectiveSelected === PLAN_WEEKLY}
                        current={currentCode === PLAN_WEEKLY}
                        locked={!offersWeekly}
                        currentLabel={t("plans.current_plan")}
                        a11yLabel={[
                            rowA11y(`Pro ${t("paywall.weekly")}`, weeklyRowPrice,
                                weeklyShownOffer ? ` ${weeklyRowPeriod}` : weeklyRowPeriod),
                            weeklyShownOffer ? introBadge(weekly, weeklyShownOffer) : null,
                            weeklyShownOffer && weeklyPrice ? t("paywall.then_price_week", { price: weeklyPrice }) : null,
                        ].filter(Boolean).join(", ")}
                        reduceMotion={reduceMotion}
                        onPress={() => {
                            if (!offersWeekly) return;
                            touchedAPlan.current = true;
                            setPicked(PLAN_WEEKLY);
                            recordPaywallEvent("PLAN_SELECTED", { source, planCode: PLAN_WEEKLY });
                        }}
                    />

                    {/* Yıllık: sunucu planı listeliyorsa. Rozet haftalığa göre tasarrufu, alt satır
                        haftalık karşılığını mağazanın kendi fiyatlarından söyler. */}
                    {!plans || yearly ? (
                        <PaywallPlanRow
                            label={`Pro ${t("paywall.annual")}`}
                            price={yearlyPrice}
                            period={t("paywall.per_year")}
                            then={yearlyPerWeek && !pricesLoading ? `≈ ${yearlyPerWeek}${t("paywall.per_week")}` : null}
                            badge={yearlySaving != null ? t("paywall.save_pct", { pct: yearlySaving }) : null}
                            selected={offersYearly && effectiveSelected === PLAN_YEARLY}
                            current={currentCode === PLAN_YEARLY}
                            locked={!offersYearly}
                            currentLabel={t("plans.current_plan")}
                            a11yLabel={[
                                rowA11y(`Pro ${t("paywall.annual")}`, yearlyPrice, t("paywall.per_year")),
                                yearlySaving != null ? t("paywall.save_pct", { pct: yearlySaving }) : null,
                            ].filter(Boolean).join(", ")}
                            reduceMotion={reduceMotion}
                            onPress={() => {
                                if (!offersYearly) return;
                                touchedAPlan.current = true;
                                setPicked(PLAN_YEARLY);
                                recordPaywallEvent("PLAN_SELECTED", { source, planCode: PLAN_YEARLY });
                            }}
                        />
                    ) : null}
                    {/* The out-of-credits placement keeps its low-commitment step:
                        someone who has just run dry is the one person for whom a
                        one-off pack is the right size of decision. */}
                    {packOffered && !packFirst ? packRow : null}
                    {exhaustedPack && !packOffered && (
                        <Pressable
                            onPress={handlePack}
                            disabled={busy}
                            accessibilityRole="button"
                            style={{
                                minHeight: 52,
                                backgroundColor: "rgba(20,32,26,0.06)",
                                borderRadius: theme.v2Layout.radius.inline, paddingVertical: 14, paddingHorizontal: 16,
                                flexDirection: "row", gap: 12,
                                alignItems: "center", justifyContent: "space-between",
                            }}
                        >
                            <Text style={{ ...theme.v2.row, color: U.ink, flex: 1 }}>
                                {packDesigns > 0
                                    ? t("paywall.pack_line_designs", { credits: exhaustedPack.credits, count: packDesigns })
                                    : t("paywall.pack_line", { credits: exhaustedPack.credits })}
                            </Text>
                            <Text style={{ ...theme.v2.row, color: U.accentBright }}>
                                {priceOfPack(exhaustedPack)}
                            </Text>
                        </Pressable>
                    )}
                </View>
            </ScrollView>

            {/* Always in view: the button, what it will charge today, and the
                three things Apple and a doubtful buyer both look for. */}
            <View style={{
                paddingHorizontal: theme.v2Layout.gutterWide, paddingTop: 10,
                paddingBottom: Math.max(insets.bottom, 12),
            }}>
                {/* Satın alınacak bir şey varsa abonelik düğmesi; yoksa —
                    yani zaten en üstteyse — dürüst olan tek kapı kredi paketi.
                    Abonelik düğmesini orada bırakmak, kullanıcıyı Apple'ın
                    "bu abonelikte zaten varsınız" uyarısına göndermekti. */}
                <Pressable
                    onPress={packSelected ? handlePack : anythingToBuy ? handleContinue : () => router.replace("/credits/packs" as never)}
                    disabled={ctaDisabled}
                    accessibilityRole="button"
                    accessibilityLabel={ctaPrice ? `${ctaLabel}, ${t("paywall.price_today", { price: ctaPrice })}` : ctaLabel}
                    accessibilityState={{ disabled: ctaDisabled, busy }}
                    style={{
                        borderRadius: 28,
                        opacity: ctaDisabled ? 0.5 : 1,
                        ...theme.elevation.goldGlowSoft,
                    }}
                >
                    <LinearGradient
                        colors={theme.gradient.primary}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={{
                            height: 56, borderRadius: 28,
                            flexDirection: "row", alignItems: "center",
                            justifyContent: "space-between", paddingHorizontal: 26, gap: 12,
                        }}
                    >
                        {busy ? (
                            <View style={{ flex: 1, alignItems: "center" }}>
                                <ActivityIndicator color={U.buttonInk} />
                            </View>
                        ) : (
                            <>
                                <Text style={{ fontFamily: "Inter-SemiBold", fontSize: 16.5, letterSpacing: 0.1, color: U.buttonInk, flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit>
                                    {ctaLabel}
                                </Text>
                                {ctaPrice ? (
                                    <FadeSwapText
                                        text={t("paywall.price_today", { price: ctaPrice })}
                                        style={{ fontFamily: "Inter-Medium", fontSize: 15, lineHeight: 21, color: U.buttonInk, opacity: 0.78 }}
                                        reduceMotion={reduceMotion}
                                    />
                                ) : null}
                            </>
                        )}
                    </LinearGradient>
                </Pressable>

                {/* 🔴 App Store 3.1.2: what is charged, how often, that it
                    renews, and how to stop it — next to the button, every time
                    a subscription can be bought. With the first-week offer the
                    regular price is spelled out in the same sentence. */}
                {trialNote ? (
                    <View style={{ marginTop: 10, gap: 3 }}>
                        <Text style={{ fontFamily: "Inter-SemiBold", fontSize: 13, lineHeight: 18, color: U.ink, textAlign: "center" }}>
                            {trialNote.lead}
                        </Text>
                        <Text style={{ ...theme.v2.caption, color: U.inkMuted, textAlign: "center" }}>
                            {trialNote.rest}
                        </Text>
                    </View>
                ) : renewal ? (
                    <Text style={{ ...theme.v2.caption, color: U.inkMuted, marginTop: 10, textAlign: "center" }}>
                        {renewal}
                    </Text>
                ) : null}

                <View style={{
                    flexDirection: "row", justifyContent: "center", alignItems: "center",
                    gap: 6, marginTop: 6,
                }}>
                    <FooterLink label={t("paywall.restore_link")} onPress={handleRestore} disabled={busy} role="button" />
                    <Text style={{ ...theme.v2.caption, color: U.inkMuted }}>·</Text>
                    <FooterLink label={t("paywall.terms")} onPress={() => Linking.openURL(TERMS_URL).catch(() => {})} role="link" />
                    <Text style={{ ...theme.v2.caption, color: U.inkMuted }}>·</Text>
                    <FooterLink label={t("paywall.privacy")} onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} role="link" />
                </View>
            </View>

            {/* Kapatma sağ üstte, bir çarpı — fotoğrafın üstünde, kendi koyu
                zemininde. Bu ekran bir yığın adımı değil, üstüne açılan bir
                teklif; açılış kapısı olarak geldiğinde arkasında dönülecek bir
                ekran yok. Ekrana sabit: kaydırmayla asla kaybolmaz. */}
            <Pressable
                onPress={() => leave("DISMISSED")}
                accessibilityRole="button"
                accessibilityLabel={t("common.close")}
                style={{
                    position: "absolute", top: insets.top + 6, right: 14,
                    width: 44, height: 44, alignItems: "center", justifyContent: "center",
                }}
            >
                <View style={{
                    width: 32, height: 32, borderRadius: 16,
                    backgroundColor: "rgba(14,13,12,0.42)",
                    alignItems: "center", justifyContent: "center",
                }}>
                    <Ionicons name="close" size={16} color="rgba(241,234,223,0.9)" />
                </View>
            </Pressable>

            {/* 3.0.0: between Apple's sheet closing and the server settling the purchase (a second
                usually, up to 20 s). Covers the screen so nothing can be bought twice meanwhile. */}
            {confirming && (
                <View
                    accessibilityRole="progressbar"
                    accessibilityLabel={t("paywall.confirming_title")}
                    style={{
                        position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
                        backgroundColor: "rgba(250,251,249,0.92)",
                        alignItems: "center", justifyContent: "center", paddingHorizontal: 36, gap: 14,
                    }}
                >
                    <ActivityIndicator size="large" color={U.accentBright} />
                    <Text style={{ ...theme.v2.displayS, color: U.ink, textAlign: "center" }}>{t("paywall.confirming_title")}</Text>
                    <Text style={{ ...theme.v2.rowQuiet, color: U.inkMuted, textAlign: "center" }}>{t("paywall.confirming_body")}</Text>
                </View>
            )}
        </View>
    );
}

/** Restore, Terms, Privacy — small, but real tap targets. */
function FooterLink({
    label, onPress, disabled, role,
}: { label: string; onPress: () => void; disabled?: boolean; role: "button" | "link" }) {
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            accessibilityRole={role}
            hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
            style={{ minHeight: 28, justifyContent: "center" }}
        >
            <Text style={{ ...theme.v2.caption, color: U.inkMuted, textDecorationLine: "underline" }}>
                {label}
            </Text>
        </Pressable>
    );
}
