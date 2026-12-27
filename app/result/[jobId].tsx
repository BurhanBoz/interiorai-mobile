/**
 * The result of a design (and, by early return, of a clip — VideoResult).
 *
 * <p><b>Redesign v3 (2026-10-10, owner's pick "4B · framed card").</b> One
 * large framed card shows the design; a BEFORE / AFTER pill on it replaces the
 * drag slider, and the fullscreen viewer is the same Modal as before. Under it,
 * in order: Save (gold, two thirds) + Share, the room video as a "Walk through
 * it" card, and "Try another style" as one row of thumbnails (4.1.0: "Shop
 * this look" sits between Save/Share and the video card). Add furniture,
 * New design and the credits-refill reminder moved behind the header's "…"
 * menu — they are still one tap from the screen, but the screen itself shows
 * the design and its actions, nothing else (owner's rule). On arrival the
 * after wipes in over the before, then the actions rise in; Reduce Motion
 * shows the end state. Only layout and motion changed: the rating ladder, the
 * dwell timer, the output signals, the first-result paywall and the video
 * polling below are untouched.
 */
import {
  View,
  Text,
  ScrollView,
  Pressable,
  ActivityIndicator,
  FlatList,
  Dimensions,
  Modal,
  StatusBar,
  Alert,
  AppState,
  ActionSheetIOS,
  Platform,
} from "react-native";
import { theme } from "@/config/theme";
import { useCatalogStore } from "@/stores/catalogStore";
import { catalogName } from "@/utils/catalogI18n";
import { useCatalogLabel } from "@/hooks/useCatalogLabel";
import { getStyleImage } from "@/components/studio/styleImages";
import { seasonOfTheme } from "@/components/studio/seasonMedia";
import { useGenerate } from "@/hooks/useGenerate";
import { useNotificationPrefs } from "@/hooks/useNotificationPrefs";

const U = theme.umber;
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import * as Notifications from "expo-notifications";
import { useJobPolling } from "@/hooks/useJobPolling";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { useAuthStore } from "@/stores/authStore";
import { track } from "@/services/analytics";
import { TopBar } from "@/components/layout/TopBar";
import { getJob, sendOutputSignal } from "@/services/jobs";
import { usePendingVideoStore } from "@/stores/pendingVideoStore";
import { VideoResult } from "@/components/result/VideoResult";
import { getFileDownloadUrl, getOutputDownloadUrl } from "@/services/files";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useImageActions } from "@/hooks/useImageActions";
import { useSubscriptionStore } from "@/stores/subscriptionStore";
import { useCreditStore } from "@/stores/creditStore";
import { useStudioStore } from "@/stores/studioStore";
import { backToTab, backToStudioThen } from "@/utils/tabNavigation";
import { requestCatalogueOnArrive } from "@/utils/catalogueOnArrive";
import { useEntitlement, useEffectiveWatermark, useEffectiveCreditRules, useEffectivePlanCode, useEffectiveFeatures } from "@/hooks/useEntitlement";
import { ZoomableImage } from "@/components/ui/ZoomableImage";
import type { CatalogItemResponse, JobResponse, JobOutputResponse, JobStatus } from "@/types/api";
import { useReviewPrompt, type ReviewTrigger } from "@/hooks/useReviewPrompt";
import { SourceSheet } from "@/components/ui/SourceSheet";
import { useSuccessCount } from "@/hooks/useSuccessCount";
import { useResumeNote } from "@/hooks/useResumeNote";
import { ResumeNote } from "@/components/ui/ResumeNote";
import { isPushAskOnScreen, canDeliverPush } from "@/hooks/usePushRegistration";
import { useAccountPrompt } from "@/hooks/useAccountPrompt";
import { useFirstResultPaywall } from "@/hooks/useFirstResultPaywall";
import { useReduceMotion } from "@/hooks/useReduceMotion";
import { ResultFrame } from "@/components/result/ResultFrame";
import { Rise } from "@/components/result/Rise";
import { WalkThroughCard } from "@/components/result/WalkThroughCard";
import { ShareCard, SHARE_CARD_W, SHARE_CARD_H } from "@/components/result/ShareCard";
import { captureRef } from "react-native-view-shot";
import { AnotherStyleRow } from "@/components/result/AnotherStyleRow";
import { LockedPreviewCard } from "@/components/result/LockedPreviewCard";
import { HeaderButton } from "@/components/ui/HeaderButton";
import { ShopTheLook } from "@/components/result/ShopTheLook";
import { outputCacheKey } from "@/utils/outputCacheKey";
import { useFavoritesStore } from "@/stores/favoritesStore";
import { isFeatureLocked } from "@/components/studio/featureCatalog";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const IMAGE_WIDTH = SCREEN_WIDTH - 48;
/**
 * The framed card: 470pt on an 844pt phone (the approved mockup), the same
 * share of the screen on a smaller one so the actions under it stay in view.
 */
const FRAME_HEIGHT = Math.min(470, Math.round(SCREEN_HEIGHT * 0.557));
/**
 * The actions rise in once the after starts its wipe — a little before it
 * lands, so the screen reads as one arrival rather than two. And never later
 * than the fallback: a slow or broken picture must not hide Save.
 */
const ACTIONS_AFTER_WIPE_MS = 480;
const ACTIONS_FALLBACK_MS = 1500;

/**
 * Resolve the image URL for display.
 *
 * Uses the pre-signed S3 URL returned by the backend in
 * {@code JobResponse.outputs[].url} (1-hour expiry, re-issued on every
 * job fetch). We deliberately do NOT go through the backend's
 * {@code /api/jobs/{id}/outputs/{outputId}/download} redirect endpoint
 * — iOS URLSession forwards the {@code Authorization: Bearer} header
 * to the S3 redirect target, which conflicts with S3's
 * {@code X-Amz-Signature} query-param auth and returns 403.
 *
 * The direct {@code output.url} is already presigned by the backend;
 * no auth header is required (or wanted — supplying one breaks S3).
 * The download proxy endpoint is still the right call for
 * save-to-photos / share flows where we intentionally pipe through
 * the backend for transaction logging.
 *
 * @param _jobId   unused — kept in signature so callers don't have to
 *                 re-plumb. Will be dropped in a future cleanup.
 * @param output   the output entity; {@code output.url} is used.
 */
function getOutputImageUrl(_jobId: string, output: JobOutputResponse): string {
  return output.url;
}

/**
 * Twenty minutes: the server's own watchdog for a clip
 * (app.jobs.video-timeout-minutes). Past it the server has already failed
 * and refunded the job; the next time this screen is focused it reads that.
 */
const VIDEO_POLL_TIMEOUT_MS = 20 * 60 * 1000;
/** Attention on a result that counts as a value signal for the rating (2.3.3). */
const RATING_DWELL_MS = 15 * 1000;

const isTerminalStatus = (s?: JobStatus | null) =>
  s === "COMPLETED" || s === "FAILED" || s === "CANCELLED";

const qualityLabelKeys: Record<string, string> = {
  STANDARD: "studio.quality_standard",
  HD: "studio.quality_hd",
  ULTRA_HD: "studio.quality_ultra_hd",
};

const modeLabelKeys: Record<string, string> = {
  REDESIGN: "studio.mode_redesign",
  EMPTY_ROOM: "studio.mode_empty_room",
  INPAINT: "studio.mode_inpaint",
  STYLE_TRANSFER: "studio.mode_style_transfer",
};

export default function ResultDetailScreen() {
  const { t, i18n } = useTranslation();
  const catalogLabel = useCatalogLabel();
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const [job, setJob] = useState<JobResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [seedCopied, setSeedCopied] = useState(false);
  // Tap on a generated image → fullscreen modal. Null = closed.
  const [fullscreenUrl, setFullscreenUrl] = useState<string | null>(null);
  // The "…" sheet as state as well as a ref (menuOnScreen): the source question below has
  // to re-render to stand aside for it. 4.1.0 — its timer used to fire under the fullscreen
  // viewer or this sheet, and two modals at once left the screen dead to touch.
  const [menuOpen, setMenuOpen] = useState(false);

  // Gate the upscale button by plan. CRITICAL: must use the EFFECTIVE
  // credit rules — during the 7-day welcome bonus the user is MAX-tier
  // server-side, so the FREE plan's rule table (which has NO
  // ULTRA_HD_UPSCALE rule) would wrongly lock the button and route the
  // user to /plans. useEffectiveCreditRules returns MAX plan's rules
  // during the trial, matching useEntitlement's feature override below.
  const creditRules = useEffectiveCreditRules();
  // Welcome-bonus-aware feature gating. useEntitlement returns
  // {enabled: true} during the 7-day MAX trial so trial users can use
  // ULTRA_HD_UPSCALE just like a MAX subscriber. Backend honours the same
  // override in ModelRoutingServiceImpl + JobServiceImpl.validateEntitlement.
  const { enabled: upscaleFeatureEnabled } = useEntitlement("ULTRA_HD_UPSCALE");
  const resetStudio = useStudioStore(s => s.reset);
  const setStudioPhoto = useStudioStore(s => s.replacePhoto);
  const setStudioMode = useStudioStore(s => s.setMode);
  const setDesignStyle = useStudioStore(s => s.setDesignStyle);
  // The photo the studio holds. "Same room, another style" re-runs the studio
  // with a new style, so it is only the SAME room when that photo is this
  // render's own — see the strip below.
  const studioPhotoFileId = useStudioStore(s => s.photo?.fileId ?? null);
  // An "already upscaled" job is one where the feature_code itself is the
  // upscale chain (jobType="UPSCALE" on the backend → featureCode
  // "ULTRA_HD_UPSCALE"). Allowing a second upscale on top of that produces
  // diminishing visual returns + double-charges credits, and the underlying
  // model (`fermatresearch/high-resolution-controlnet-tile`) refuses 4K
  // input gracefully but slowly — the right product answer is to lock the
  // CTA so the user can't re-trigger the chain. We leave the button
  // visible as a "you already enhanced this" affordance rather than
  // hiding it (hiding would confuse users into thinking they lost
  // access). Pressed while disabled is a no-op.
  const isAlreadyUpscaled = job?.featureCode === "ULTRA_HD_UPSCALE";
  // Effective upscale cost (FLUX MAX rules → 7 cr, PRO → 5 cr, etc.). Shown
  // on the button subtitle and in the pre-flight confirmation so the user
  // never gets debited without knowing the amount up front.
  const upscaleCost =
    creditRules.find(r => r.featureCode === "ULTRA_HD_UPSCALE")?.creditCost ?? null;
  const canUpscale =
    !isAlreadyUpscaled && upscaleFeatureEnabled && upscaleCost != null;
  // IO-1 Expand (V57) — enabled on every active plan; hidden on chain jobs
  // (jobType UPSCALE/EXPAND → featureCode tells us) because the backend
  // rejects chain-of-chain in both directions.
  const { enabled: expandFeatureEnabled } = useEntitlement("EXPAND_VIEW");
  const isChainJob =
    job?.featureCode === "ULTRA_HD_UPSCALE" || job?.featureCode === "EXPAND_VIEW";
  const expandCost =
    creditRules.find(r => r.featureCode === "EXPAND_VIEW")?.creditCost ?? null;
  const canExpand = !isChainJob && expandFeatureEnabled && expandCost != null;
  // Resolution the upscale delivers: PRO (top tier) = 4K Topaz 4x; the 2K
  // branch only serves legacy sandbox tiers. Surfaced in the confirm dialog
  // + button so the user sees the real target before spending credits.
  const effectiveTier = useEffectivePlanCode();
  const upscaleResolution = effectiveTier === "PRO" ? "4K" : "2K";

  /* ── Room video (V183) ─────────────────────────────────────────────
   *
   * Gated through plan_features (ROOM_VIDEO) — BASE and PRO since V187 —
   * read through the same trial-aware hook every other gate uses. The price
   * comes from the effective rules first; FREE has no ROOM_VIDEO rule, so it
   * falls back to the feature's own creditsPerUse (15), the number the locked
   * button shows beside its lock. The backend re-checks all of it and
   * answers 403 PLAN_UPGRADE_REQUIRED if the client is wrong.
   */
  const { enabled: videoFeatureEnabled } = useEntitlement("ROOM_VIDEO");
  const effectiveFeatures = useEffectiveFeatures();
  const videoCost =
    creditRules.find((r) => r.featureCode === "ROOM_VIDEO")?.creditCost
    ?? effectiveFeatures.find((f) => f.featureCode === "ROOM_VIDEO")?.creditsPerUse
    ?? null;
  const canAfford = useCreditStore((s) => s.canAfford);
  // Subscribed to the number itself: the row under the design re-renders when a purchase lands.
  const balanceNow = useCreditStore((s) => s.balance);
  const fetchBalance = useCreditStore((s) => s.fetchBalance);
  // The clip is created on its own screen now (video-progress); nothing here is ever mid-request.
  const videoSubmitting = false;
  // The clip of this render, and the button IS its status. Seeded from the
  // server's answer on the job (videoJobId / videoStatus), set the moment
  // the user starts one, and kept current by polling while it renders.
  //
  // 🔴 The polling is the fix for 2026-09-25: the button said "Video
  // hazırlanıyor" and stayed that way after the clip had finished, because
  // nothing on this screen ever looked at the clip again.
  const [video, setVideo] = useState<{ id: string; status: JobStatus } | null>(null);
  const [isFocused, setIsFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, []),
  );
  // Whether this device will hear about the finished clip — decides which
  // promise the in-progress button makes (a push, or just the gallery).
  const [pushGranted, setPushGranted] = useState<boolean | null>(null);
  const videoFailureShown = useRef<string | null>(null);

  // Watermark — whether THIS ACCOUNT's pictures are stamped. Since 4.0.0 the
  // server's rule is "a payer never sees one": an active plan, the welcome
  // trial, or any credit pack ever bought. The stamp is in the picture itself
  // (the server draws it); what the app adds is the way out of it, below.
  const accountWatermarked = useEffectiveWatermark();
  const flatListRef = useRef<FlatList>(null);
  const authHeaders = useAuthHeaders();
  /** The off-screen before/after card that "Share" captures (2.4.1). */
  const shareCardRef = useRef<View>(null);
  /** The cache keys whose pictures the card has finished loading — keyed, so a swapped output is not mistaken for loaded. */
  const cardLoaded = useRef<{ before?: string; after?: string }>({});

  useEffect(() => {
    if (!jobId) return;
    (async () => {
      try {
        const data = await getJob(jobId);
        setJob(data);
      } catch {
        // The "something went wrong" state below is what a failed read shows.
      } finally {
        setLoading(false);
      }
    })();
  }, [jobId]);

  // Back on this screen from anywhere — the clip, the gallery, a push —
  // read the job again. The screen stays mounted underneath the clip it
  // opened, so without this it kept the state it had when it was left.
  // The first focus is the mount above; only the returns re-read.
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnce.current) {
        focusedOnce.current = true;
        return;
      }
      if (!jobId) return;
      getJob(jobId).then(setJob).catch(() => {});
    }, [jobId]),
  );

  // The server's word on this render's clip. A clip this visit already
  // followed to its end is not overwritten by an older read of the job.
  useEffect(() => {
    const id = job?.videoJobId;
    if (!id) return;
    setVideo((prev) =>
      prev && prev.id === id && isTerminalStatus(prev.status)
        ? prev
        : { id, status: job?.videoStatus ?? "PENDING" });
  }, [job?.videoJobId, job?.videoStatus]);

  useEffect(() => {
    Notifications.getPermissionsAsync()
      .then((p) => setPushGranted(canDeliverPush(p)))
      .catch(() => setPushGranted(false));
  }, []);

  // While the clip renders, look at it. Every five seconds is plenty for a
  // job measured in minutes; twenty minutes matches the server's own
  // watchdog for a clip (app.jobs.video-timeout-minutes), after which the
  // server has failed and refunded it and the next focus reads that.
  useJobPolling(
    // Only while this screen is in front: with the clip's own progress screen on top, that
    // screen follows the clip, and two pollers meant two failure alerts.
    isFocused && video && !isTerminalStatus(video.status) ? video.id : null,
    (polled) => {
      setVideo({ id: polled.id, status: polled.status });
      if (polled.status === "COMPLETED") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        fetchBalance().catch(() => {});
      } else if (
        (polled.status === "FAILED" || polled.status === "CANCELLED")
        && videoFailureShown.current !== polled.id
      ) {
        videoFailureShown.current = polled.id;
        fetchBalance().catch(() => {});
        Alert.alert(t("generation.failed"), t("generation.video_failed_body"));
      }
    },
    5000,
    { timeoutMs: VIDEO_POLL_TIMEOUT_MS },
  );

  const outputs = job?.outputs ?? [];
  const currentOutput = outputs[activeIndex];

  // Post-result prompts: the offer (2nd result since 2.6.0, below), the notification ask
  // (1st, once the offer has closed), the account ask (5th, guests, when enabled) — and the rating,
  // which is keyed to a value signal rather than a visit number.
  const firstResultBeforeUrl = job?.inputFile?.id ? getFileDownloadUrl(job.inputFile.id) : "";
  const firstResultAfterUrl = job && currentOutput ? getOutputImageUrl(job.id, currentOutput) : undefined;
  // 3.1.0: the offer is back on the FIRST result (pack first); 2.6.0 had it on the second — the same visit the "second_result" rating
  // signal fires on — so a visit that scheduled the offer keeps the rating back.
  const offerThisVisit = useFirstResultPaywall(job, firstResultAfterUrl, firstResultBeforeUrl);
  const offerThisVisitRef = useRef(false);
  offerThisVisitRef.current = offerThisVisit;
  // RATING FIRST (2.3.3, owner's rule): this screen asks for the rating and
  // nothing else before it. The notification question moved to the progress
  // screen (usePushPermissionAsk there); the account ask waits until the
  // rating has had its turn — asked and left alone for a moment, or ruled out
  // (budget spent, too soon, unavailable) — and the rating in turn waits for
  // anything still on screen, so no two sheets stack.
  const otherAskOnScreen = useRef(false);
  // v3: the header's "…" menu is an action sheet — while it is up, the system
  // rating sheet would land on top of a choice the user is making.
  const menuOnScreen = useRef(false);

  // THE RATING WAITS; IT DOES NOT STAND DOWN (2.0.0)
  //
  // Until 1.7.1 the rating gave up whenever another prompt had "claimed" the
  // visit, and the claims outlived the prompts. The where-did-you-hear sheet
  // left this screen in the 19 September redesign (0243ec2) but its claim
  // did not: its flag could never be set again, so from the third result on
  // every visit was "claimed" and the people most likely to rate were never
  // asked. The first-result paywall claimed the whole first visit, even after
  // it had closed. The owner's call is that the rating must reach people, so
  // the only question left is the one iOS actually cares about — is anything
  // on screen RIGHT NOW that the system sheet would be refused over? — and
  // useReviewPrompt re-asks it until the answer is no.
  const screenFocused = useRef(true);
  useFocusEffect(
    useCallback(() => {
      // A paywall, the welcome screen after a purchase, a clip: while any of
      // them is on top, this screen is not the one the user is looking at.
      screenFocused.current = true;
      return () => { screenFocused.current = false; };
    }, []),
  );
  // The first value signal of this visit wins; later ones do not restart the
  // ask's schedule (2.3.3: the signal names its trigger for `rating_asked`).
  const [valueSignal, setValueSignal] = useState<ReviewTrigger | null>(null);
  const signalValue = useCallback(
    (trigger: ReviewTrigger) => setValueSignal((v) => v ?? trigger),
    [],
  );
  // Back from a purchase this screen started (2.0.0): the video button, or a
  // style in the "another style" strip that ran into an empty wallet.
  const [resumeVideo, hideResumeVideo] = useResumeNote(["RESULT_VIDEO"]);
  const [resumeRestyle, hideResumeRestyle] = useResumeNote(["GENERATE"]);
  // …or the "Remove watermark" pill on the picture (4.0.0).
  const [resumeWatermark, hideResumeWatermark] = useResumeNote(["WATERMARK"]);

  /* ── Watermark → purchase (4.0.0) ─────────────────────────────────
   *
   * Each output says whether the picture it hands back is stamped
   * (`watermarked`) and whether a clean copy is waiting behind a purchase
   * (`cleanAvailable`). A server older than 4.0.0 says neither, and then the
   * account's own flag is the best guess.
   *
   * The pill is an offer, so it shows only to someone it can be sold to: a
   * stamped picture AND an account that is still stamped. A payer looking at
   * an old stamped design that has no clean copy has nothing left to buy, and
   * a pill there would open a paywall that cannot help.
   */
  const outputWatermarked = currentOutput ? (currentOutput.watermarked ?? accountWatermarked) : false;
  const offerWatermarkRemoval = outputWatermarked && accountWatermarked;
  // Only a clean copy the server has promised may be promised on the paywall.
  const cleanPromised = currentOutput?.cleanAvailable === true;
  const handleRemoveWatermark = () => {
    if (!firstResultAfterUrl) return;
    Haptics.selectionAsync();
    track("watermark_remove_tapped", { clean: cleanPromised });
    hideResumeWatermark();
    router.push({
      pathname: "/paywall",
      params: {
        source: "WATERMARK",
        resume: "WATERMARK",
        beforeUrl: firstResultBeforeUrl,
        afterUrl: firstResultAfterUrl,
        clean: cleanPromised ? "1" : "0",
      },
    } as never);
  };
  // Back from that purchase. The focus effect above has already re-read the
  // job (and the purchase itself re-read the account: the paywall for a plan,
  // creditPacksStore for a pack). This covers what is left: a server that had
  // not finished settling the purchase when the job was read — the picture is
  // then still the stamped one although a clean copy exists — so the job is
  // read again, a few times, a moment apart.
  const cleanRetries = useRef(0);
  const cleanPending = resumeWatermark && currentOutput?.watermarked === true && cleanPromised;
  useEffect(() => {
    if (!cleanPending || !jobId || cleanRetries.current >= 4) return;
    const timer = setTimeout(() => {
      cleanRetries.current += 1;
      getJob(jobId).then(setJob).catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, [cleanPending, jobId, job]);

  // Stable, so the clip's watched-timer is not restarted by every render here.
  const markValue = useCallback(() => signalValue("video"), [signalValue]);

  // MORE DOORS TO THE RATING (2.3.3)
  //
  // Save and share were the only value signals, and in the 30 days to
  // 9 October 152 people generated, 6 saved and nobody shared — the ask could
  // reach seven people a month, and every storefront we advertise in showed
  // zero ratings. Two more signs that a render was worth looking at, both on
  // the user's own time: the second result this install has viewed (one in
  // five users gets there), and fifteen seconds of attention on a result.
  // The fullscreen viewer is the third, in openFullscreen below.
  const successCount = useSuccessCount(outputs.length > 0);
  useEffect(() => {
    if (successCount >= 2) signalValue("second_result");
  }, [successCount, signalValue]);
  // 4.1.0 — the result was on screen. Once per job per visit, pictures only (a clip
  // reports `video_viewed` from its own screen). Until here the only trace of a result
  // seen was a route segment that was the job's UUID.
  const viewedJob = useRef<string | null>(null);
  useEffect(() => {
    if (!job || outputs.length === 0 || viewedJob.current === job.id) return;
    if (job.jobType === "VIDEO" || (outputs[0]?.mimeType ?? "").startsWith("video/")) return;
    viewedJob.current = job.id;
    track("result_viewed", {
      feature: job.featureCode ?? null,
      mode: job.designMode ?? null,
      style: job.designStyleName ?? null,
      nth: successCount,
      // 4.2.0: can this wallet pay for another look, and does it refill (one free credit, no refill)?
      balance: balanceNow,
      refills: useCreditStore.getState().freeCreditRecurring,
    });
    // successCount settles a tick after the outputs arrive; the first value is good enough
    // to tell a first result from a later one, which is all `nth` is for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.id, outputs.length]);
  useEffect(() => {
    if (outputs.length === 0) return;
    const timer = setTimeout(() => {
      if (screenFocused.current && AppState.currentState === "active") signalValue("dwell");
    }, RATING_DWELL_MS);
    return () => clearTimeout(timer);
  }, [outputs.length, signalValue]);
  const ratingTurn = useReviewPrompt(valueSignal, () =>
    !screenFocused.current
    || offerThisVisitRef.current // the second-result offer is on its way (2.6.0)
    || otherAskOnScreen.current // the account alert
    || isPushAskOnScreen()      // the progress screen's question, if it is still up
    || fullscreenUrl != null    // the fullscreen viewer is a Modal
    || menuOnScreen.current,    // the header's "…" action sheet (v3)
  );
  const accountAskOnScreen = useAccountPrompt(outputs.length > 0 && ratingTurn === "clear");
  otherAskOnScreen.current = accountAskOnScreen;

  /* ── The arrival (v3) ──────────────────────────────────────────────
   *
   * The card wipes the after in over the before (ResultFrame), and the
   * actions rise in behind it. Pure presentation: nothing here feeds the
   * rating, the dwell timer above (which counts from the outputs arriving,
   * not from the animation ending) or the first-result paywall's own clock.
   * `actionsShown` only ever turns true; the fallback guarantees Save is on
   * screen within 1.5 s of the result even if the picture never loads.
   */
  const reduceMotion = useReduceMotion();
  const [actionsShown, setActionsShown] = useState(false);
  useEffect(() => {
    if (outputs.length === 0 || actionsShown) return;
    if (reduceMotion) {
      setActionsShown(true);
      return;
    }
    const timer = setTimeout(() => setActionsShown(true), ACTIONS_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [outputs.length, actionsShown, reduceMotion]);
  const arrivalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (arrivalTimer.current) clearTimeout(arrivalTimer.current);
  }, []);
  const handleArrived = useCallback(() => {
    if (arrivalTimer.current) return;
    arrivalTimer.current = setTimeout(() => setActionsShown(true), ACTIONS_AFTER_WIPE_MS);
  }, []);

  // How long the result actually held attention (V74). Without this the
  // only thing we could see was that 11% of people downloaded, which says
  // nothing about the other 89% — a render nobody wanted and a render
  // nobody looked at produced identical data.
  //
  // Measured per output: switching between variants closes one window and
  // opens the next, so two variants viewed for a minute each read as two
  // minutes across two outputs rather than one blurred total. Sent on the
  // way out (unmount, or the app going to background) because that is the
  // only moment the duration is known.
  const viewedId = currentOutput?.id;
  useEffect(() => {
    if (!viewedId) return;
    const openedAt = Date.now();
    let sent = false;
    const flush = () => {
      if (sent) return;
      sent = true;
      const dwell = Date.now() - openedAt;
      // Under a second is a swipe passing through, not a view.
      if (dwell >= 1000) sendOutputSignal(viewedId, "VIEW", dwell);
    };
    const sub = AppState.addEventListener("change", (st) => {
      if (st !== "active") flush();
    });
    return () => {
      sub.remove();
      flush();
    };
  }, [viewedId]);



  /**
   * Build the image source for expo-image.
   *
   * No {@code headers} — the URI is a pre-signed S3 URL
   * (see {@link getOutputImageUrl}). Supplying an Authorization
   * header forces S3 to refuse the request (403 — mixed auth
   * mechanisms).
   */
  const getImageSource = (output: JobOutputResponse) => ({
    uri: getOutputImageUrl(job!.id, output),
  });

  const { saveToPhotos, shareImage, isDownloading, isSharing } =
    useImageActions();

  const handleShare = async () => {
    const url = currentOutput
      ? getOutputImageUrl(job!.id, currentOutput)
      : undefined;
    if (!url) return;
    // Sharing is as strong a vote as saving — the render is leaving the
    // app either way — and until V74 it fired no signal at all, so every
    // user who sent a design to WhatsApp counted as someone who did
    // nothing with it.
    if (currentOutput?.id) sendOutputSignal(currentOutput.id, "SHARE");
    // The server already counts THAT a share happened. What it cannot see is
    // how often, against how many saves — the ratio that says whether making
    // the share carry a link is worth doing at all.
    track("result_shared", {
      style: job?.designStyleName ?? null,
      feature: job?.featureCode ?? null,
    });
    signalValue("share");
    // 2.4.1: the before/after card (components/result/ShareCard), captured from
    // the off-screen view. Falls back to the plain render when either picture
    // has not loaded or the capture fails — sharing must never get worse.
    let shareUri = url;
    const wantAfter = currentOutput?.id ? outputCacheKey(currentOutput) : undefined;
    const wantBefore = job?.inputFile?.id ? `input-${job.inputFile.id}` : undefined;
    const ready = () => !!wantAfter && !!wantBefore
      && cardLoaded.current.after === wantAfter && cardLoaded.current.before === wantBefore;
    try {
      const deadline = Date.now() + 2500;
      while (!ready() && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 100));
      }
      if (ready() && shareCardRef.current) {
        const shot = await captureRef(shareCardRef, {
          format: "jpg", quality: 0.92, result: "tmpfile",
          // Points: view-shot multiplies by the screen scale (3× → 1080 × 1350).
          width: SHARE_CARD_W, height: SHARE_CARD_H,
        });
        // view-shot can return a bare path; the share helper only treats file:// as local.
        shareUri = shot.startsWith("file://") ? shot : `file://${shot}`;
      }
    } catch {
      shareUri = url;
    }
    track("result_share_card", { card: shareUri !== url });
    // Share the actual image file (downloaded from the pre-signed S3
    // URL), not just the URL string. iMessage / WhatsApp / Mail get a
    // real attachment instead of a paste-this-into-a-browser link.
    // No auth headers — the URL is pre-signed (see getOutputImageUrl).
    await shareImage(shareUri, {
      nameHint: job?.designStyleName?.toLowerCase().replace(/\s+/g, "-"),
    });
  };

  const handleDownload = async () => {
    const url = currentOutput
      ? getOutputImageUrl(job!.id, currentOutput)
      : undefined;
    if (!url) return;
    // C1: a download is the strongest quality vote we have — the user is
    // taking this render OUT of the app. Fire-and-forget by contract.
    if (currentOutput?.id) sendOutputSignal(currentOutput.id, "DOWNLOAD");
    track("result_saved", { style: job?.designStyleName ?? null, feature: job?.featureCode ?? null });
    signalValue("save");
    // No auth headers — see getOutputImageUrl.
    await saveToPhotos(url, {
      nameHint: job?.designStyleName?.toLowerCase().replace(/\s+/g, "-"),
    });
  };

  /* ── "Same room, another style" ──────────────────────────────────
   *
   * Re-runs the generation the user is already looking at, with the photo
   * and room type they already chose and one style swapped. It goes through
   * useGenerate like every other charge — the style change does not make it
   * a different kind of transaction, and a second path to the wallet is a
   * second place for a double-charge to live.
   */
  const styleList = useCatalogStore((s) => s.designStyles);
  const seasons = useCatalogStore((s) => s.seasons);
  const leadingThemes = useCatalogStore((s) => s.seasonalThemes);
  // A seasonal render (2.5.0) restyles with another THEME, never a style: the
  // store still holds mode SEASONAL, and the server refuses a style on it.
  // V202: the themes of this render's own season, not the leading one's.
  // Only while that season is open (5.0.0): after it, the row offers styles and leads to a redesign.
  const jobSeason = seasonOfTheme(seasons, job?.designStyleName);
  const seasonOver = job?.designMode === "SEASONAL" && styleList.length > 0 && !jobSeason;
  const seasonalJob = job?.designMode === "SEASONAL" && !seasonOver;
  const designStyles = seasonalJob ? (jobSeason?.themes ?? leadingThemes) : styleList;
  const { generate, isSubmitting: restyling, cost: restyleCost } = useGenerate();
  /** Finished in the last minutes, decided once per design: its shopping list may still be on its way. */
  const justMade = useMemo(
    () => job?.finishedAt != null && Math.abs(Date.now() - Date.parse(job.finishedAt)) < 3 * 60_000,
    [job?.id, job?.finishedAt],
  );
  // Which thumbnail is rendering, so the tap shows on the thing tapped.
  const [restyleCode, setRestyleCode] = useState<string | null>(null);

  /** The composer as a redesign of the same photo, out of a season that is over. */
  const openAsRedesign = (style: CatalogItemResponse | null) => {
    const st = useStudioStore.getState();
    st.setMode("REDESIGN");
    st.setSeasonCode(null);
    st.setDesignStyle(style);
    backToStudioThen("/studio/composer");
  };

  const handleRestyle = async (code: string) => {
    hideResumeRestyle();
    const style = designStyles.find((s) => s.code === code);
    if (!style || restyling || videoSubmitting) return;
    Haptics.selectionAsync();
    track("result_restyle_tapped", {
      style: code, seasonal: seasonalJob, door: "pick",
      locked: restyleCost != null && balanceNow < restyleCost,
    });
    if (seasonOver) {
      // Another kind of design than the one on screen: ordered on the composer, where its price stands.
      openAsRedesign(style);
      return;
    }
    setRestyleCode(code);
    setDesignStyle(style);
    try {
      // The style goes in explicitly — generate() would otherwise use the
      // style of the render it was built in (see useGenerate).
      await generate({ designStyle: style, from: "result_restyle" });
    } finally {
      setRestyleCode(null);
    }
  };

  /* ── The reminder toggle IS the notification opt-in ───────────────
   *
   * The OS prompt is requested HERE, on a switch the user just moved,
   * rather than at launch where it arrives before the app has earned it.
   * A refusal leaves the switch off — the toggle must never claim a
   * permission it did not get.
   */
  // 🔴 Bu anahtar da SUNUCUYA yazıyor. Eskiden cihazdaki bir boolean'ı
  // çeviriyordu, yani "Hatırlatma kapalı" diyen kullanıcıya hatırlatma
  // gitmeye devam ediyordu. Ayarlar'daki ana anahtarla aynı kancayı
  // paylaşıyor — tek gerçek, iki yüzey.
  const notifPrefs = useNotificationPrefs();
  const remind = notifPrefs.enabled === true;

  const handleRemindChange = async (next: boolean) => {
    Haptics.selectionAsync();
    if (next === remind) return;
    const now = await notifPrefs.toggle();
    if (next && !now) {
      Alert.alert(t("result.reminder_denied_title"), t("result.reminder_denied_body"));
    }
  };

  /**
   * Büyüt: üretilen görseli tam ekranda, yakınlaştırılabilir olarak açar.
   *
   * <p>Eskiden bu bir NAVİGASYONDU — /result/compare, yani ikinci bir
   * before/after kaydırıcısı. Kullanıcı zaten bir kaydırıcıya bakarken onu
   * ikinci bir kaydırıcıya götürüyordu ve dönüş yolu geri düğmesiydi; hedef
   * ekran da yeniden tasarlanmamış, eski dilde kalmıştı. Şimdi bir modal:
   * aynı yerin üstünde açılıyor, kapanınca hiçbir şey kaybolmuyor — sonuç
   * ekranı, kaydırıcının bırakıldığı yer, seçili stil, hepsi duruyor.
   */
  const openFullscreen = () => {
    if (!currentOutput || !job) return;
    // Looking closer is a value signal too (2.3.3); the ask waits for the
    // viewer to close — it is a Modal, see useReviewPrompt's isBlocked.
    signalValue("fullscreen");
    track("result_fullscreen_opened", { feature: job.featureCode ?? null });
    setFullscreenUrl(getOutputImageUrl(job.id, currentOutput));
  };

  /**
   * Yeni tasarım: Stüdyo'nun ilk ekranına döner.
   *
   * <p>🔴 Sonuç ekranının tek çıkışı sol üstteki geri okuydu ve o, üretim
   * ilerleme ekranına geri dönüyordu — yani biten bir işin ilerlemesine.
   * Kullanıcının buradan gitmek istediği tek yer bir sonraki tasarım.
   * 🔴 replace değil dismissTo (TestFlight 2.4.0, 11 Eki): replace kökteki
   * yığına İKİNCİ bir sekme gezgini koyuyordu; katalog ve Oluştur başka
   * kopyada açılıyordu. backToTab var olan sekmelere geri sarar — sonuç ekranı
   * yine yığından düşer, Stüdyo'dan geri gelince bitmiş işe düşülmez.
   */
  const handleNewDesign = () => {
    Haptics.selectionAsync();
    backToTab("studio");
  };

  /**
   * Add furniture: this render's ROOM goes to the composer, then the catalogue
   * opens once. 🔴 It used to push "/studio/composer?sheet=catalogue" from here
   * — a second tab navigator on top of this screen, with no photo in it (the
   * composer spun forever) and a param that re-opened the catalogue on every
   * remount. Room type and style are not carried: the job only names them, and
   * both are chosen again on the composer anyway (they are required).
   */
  const handleAddFurniture = () => {
    const input = job?.inputFile;
    if (input?.id) {
      setStudioPhoto({
        uri: getFileDownloadUrl(input.id),
        fileId: input.id,
        width: input.width ?? null,
        height: input.height ?? null,
      });
    }
    setStudioMode(job?.designMode === "EMPTY_ROOM" ? "EMPTY_ROOM" : "REDESIGN");
    requestCatalogueOnArrive();
    backToStudioThen("/studio/composer");
  };

  /*
   * Keep going from the finished design (4.5.0, the website's two doors under a result): the picture
   * itself becomes the studio's photo, for a new design or for Magic Edit on it. Its own room and style
   * go along where the catalogue knows them — Magic Edit needs both and the composer opens filled in.
   * Not offered on a server that does not say which file the picture is.
   */
  const designFileId = currentOutput?.fileId ?? null;
  const takeDesignAsPhoto = () => {
    if (!designFileId) return false;
    useStudioStore.getState().startFromDesign({
      uri: getFileDownloadUrl(designFileId),
      fileId: designFileId,
      width: currentOutput?.width ?? null,
      height: currentOutput?.height ?? null,
    });
    const { roomTypes, designStyles: allStyles } = useCatalogStore.getState();
    const studio = useStudioStore.getState();
    studio.setRoomType(roomTypes.find((r) => r.name === job?.roomTypeName) ?? null);
    studio.setDesignStyle(allStyles.find((s) => s.name === job?.designStyleName) ?? null);
    return true;
  };
  const handleStartFromDesign = () => {
    if (!takeDesignAsPhoto()) return;
    setStudioMode(job?.designMode === "OUTDOOR" ? "OUTDOOR" : "REDESIGN");
    backToStudioThen("/studio/composer");
  };
  const handleEditDesign = () => {
    // The Studio's own gate on this tool: a plan without it sees the plans, as on the reference step.
    const locked = isFeatureLocked("INPAINT", effectiveTier)
      || (effectiveFeatures.length > 0 && !(effectiveFeatures.find((f) => f.featureCode === "INPAINT")?.enabled ?? true));
    if (locked) {
      router.push("/paywall?source=RESULT_STYLE" as never);
      return;
    }
    if (!takeDesignAsPhoto()) return;
    useStudioStore.getState().setPrompt("");
    backToStudioThen("/studio/smart-edit?tool=replace");
  };

  /** The photo this design was made from, when the design is a room's own (not an upscale, an expand or a clip). */
  const roomOfJob =
    job?.inputFile?.id && !job.parentJobId && (job.jobType == null || job.jobType === "INTERIOR_DESIGN")
      ? job.inputFile.id
      : null;

  /*
   * Favourite (4.1.0). The gallery has had a Favorites chip since v2 and, since the v3
   * redesign, nothing that could add to it. The heart is in the header beside "…": a
   * state of the design, not an action that leaves the app like Save and Share.
   */
  const favoriteIds = useFavoritesStore((s) => s.ids);
  const toggleFavorite = useFavoritesStore((s) => s.toggle);
  const favorited = currentOutput ? favoriteIds.includes(currentOutput.id) : false;
  const handleFavorite = () => {
    if (!currentOutput) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    track("favorite_toggled", { on: !favorited, surface: "result" });
    toggleFavorite(currentOutput.id);
  };

  /*
   * "Reference" in the another-style row = "Copy this look". A plan that includes it goes
   * to the reference step with this room still loaded; until 4.1.0 the thumbnail opened
   * the paywall for everyone, Pro subscribers included (AnotherStyleRow).
   */
  const referenceLocked = isFeatureLocked("STYLE_TRANSFER", effectiveTier)
    || (effectiveFeatures.length > 0
      && !(effectiveFeatures.find((f) => f.featureCode === "STYLE_TRANSFER")?.enabled ?? true));
  const handleReference = () => {
    Haptics.selectionAsync();
    track("result_restyle_tapped", { style: null, seasonal: false, door: "reference" });
    hideResumeRestyle();
    setStudioMode("STYLE_TRANSFER");
    // Not a push from here: see utils/tabNavigation. The studio still holds this photo.
    backToStudioThen("/studio/style-transfer");
  };

  /**
   * The header's "…" (v3): the three things that used to sit under the
   * design and did not fit the framed card — Add furniture, New design, and
   * the credits-refill reminder. Same handlers as before; only the door moved.
   * The reminder line says what the tap will do (turn it on / off), because a
   * menu row cannot show a switch's state.
   */
  const handleMore = () => {
    Haptics.selectionAsync();
    const roomFileId = roomOfJob;
    const items: { label: string; action: string; run: () => void }[] = [
      // 4.1.0: the way from a design to its room (My Home). There was none.
      ...(roomFileId
        ? [{ label: t("gallery.open_room"), action: "open_room", run: () => router.push(`/my-room/${roomFileId}` as never) }]
        : []),
      ...(designFileId
        ? [
            { label: t("result.start_from_design"), action: "start_from_design", run: handleStartFromDesign },
            { label: t("studio.tool_replace"), action: "edit_object", run: handleEditDesign },
          ]
        : []),
      {
        label: t("studio.add_furniture"),
        action: "add_furniture",
        run: handleAddFurniture,
      },
      { label: t("result.new_design"), action: "new_design", run: handleNewDesign },
      // "Remind me when credits refill" — only while a free credit does come back.
      ...(useCreditStore.getState().freeCreditRecurring
        ? [{
            label: remind ? t("result.reminder_turn_off") : t("result.remind_me"),
            action: "reminder",
            run: () => { void handleRemindChange(!remind); },
          }]
        : []),
    ];
    const done = (i: number | undefined) => {
      menuOnScreen.current = false;
      setMenuOpen(false);
      if (i != null && i < items.length) {
        track("result_menu_action", { action: items[i].action });
        items[i].run();
      }
    };
    menuOnScreen.current = true;
    setMenuOpen(true);
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [...items.map((x) => x.label), t("common.cancel")],
          cancelButtonIndex: items.length,
          userInterfaceStyle: "dark",
        },
        done,
      );
    } else {
      Alert.alert(
        t("result.more_actions"),
        undefined,
        [
          ...items.map((x, i) => ({ text: x.label, onPress: () => done(i) })),
          { text: t("common.cancel"), style: "cancel" as const, onPress: () => done(undefined) },
        ],
        { cancelable: true, onDismiss: () => done(undefined) },
      );
    }
  };

  /**
   * The button's three faces, straight from the clip's status. A finished
   * clip is "watch" — a second tap on a finished render can never buy a
   * second clip — and a failed one is "make" again, its credits already back.
   */
  // A clip request still on its way to the server (video-progress, 10–40 s of Claude before the
  // row exists) counts as in progress — otherwise a second tap would start a second, paid clip.
  const videoCreating = usePendingVideoStore((s) => (job ? s.byParent[job.id]?.status === "creating" : false));
  const videoState: "make" | "progress" | "watch" =
    videoCreating ? "progress"
    : !video ? "make"
    : video.status === "COMPLETED" ? "watch"
    : video.status === "FAILED" || video.status === "CANCELLED" ? "make"
    : "progress";

  /**
   * Bring it to life — one tap, no dialog (owner decision 2026-09-24: the
   * price is already printed on the button). Three doors, in this order: a
   * finished clip is opened (nothing is charged); a plan below PRO goes to
   * the paywall; an empty wallet goes to the credits paywall. Otherwise the
   * clip is started and the user is free to leave: it renders in the
   * background, a push says when it is done, and it lands in the gallery.
   * Nobody waits on a screen — the first live clip was still rendering
   * after eight minutes.
   */
  const handleVideo = async () => {
    if (!job || !currentOutput || videoSubmitting) return;
    Haptics.selectionAsync();
    track("video_card_tapped", {
      state: videoState,
      locked: !videoFeatureEnabled,
      affordable: videoCost == null ? null : canAfford(videoCost),
    });

    if (videoState === "watch" && video) {
      router.push(`/result/${video.id}` as never);
      return;
    }
    const imageUrl = getOutputImageUrl(job.id, currentOutput);
    if (videoState === "progress") {
      // Back to the wait it was left on — nothing new is started.
      router.push({
        pathname: "/generation/video-progress",
        params: { parentJobId: job.id, outputId: currentOutput.id, imageUrl, videoJobId: video?.id ?? "" },
      } as never);
      return;
    }
    hideResumeVideo();
    // The paywall shows THIS design as the thing about to move, and after a
    // purchase hands the user back here with a note beside this button.
    const videoPaywall = (source: "RESULT_VIDEO" | "CREDITS_EXHAUSTED") =>
      router.push({
        pathname: "/paywall",
        params: { source, afterUrl: imageUrl, resume: "RESULT_VIDEO" },
      } as never);
    if (!videoFeatureEnabled) {
      videoPaywall("RESULT_VIDEO");
      return;
    }
    if (videoCost != null && !canAfford(videoCost)) {
      videoPaywall("CREDITS_EXHAUSTED");
      return;
    }

    // 2.3.0: the wait has a screen of its own (the design blurred behind, a phase, a bar), the
    // same as a design's. It creates the clip, survives being left, and comes back here when the
    // clip is done — this button then reads "Watch the video".
    router.push({
      pathname: "/generation/video-progress",
      params: { parentJobId: job.id, outputId: currentOutput.id, imageUrl },
    } as never);
  };

  if (loading) {
    return (
      <SafeAreaView
        edges={[]}
        className="flex-1 bg-surface items-center justify-center"
      >
        <ActivityIndicator size="large" color={theme.color.goldMidday} />
      </SafeAreaView>
    );
  }

  if (!job) {
    return (
      <SafeAreaView
        edges={[]}
        className="flex-1 bg-surface items-center justify-center px-8"
      >
        <Ionicons name="alert-circle-outline" size={48} color={theme.color.onSurfaceMuted} />
        <Text
          className="font-headline text-on-surface mt-4"
          style={{ ...theme.text.headline }}
        >
          {t("errors.generic")}
        </Text>
        <Pressable onPress={() => router.back()} className="mt-6">
          <Text
            className="font-label text-secondary"
            style={{
              ...theme.text.label,
            }}
          >
            {t("common.back")}
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  /* ── A clip, not a picture (V183) ──────────────────────────────────
   * Same route, different screen: the gallery pushes /result/{id} for every
   * job, and a before/after slider of an mp4 is not a result. Every hook
   * above has already run, so this early return is safe. */
  if (job.jobType === "VIDEO" || (currentOutput?.mimeType ?? "").startsWith("video/")) {
    return <VideoResult job={job} onValue={markValue} />;
  }

  /* ── Umber result (2026-09-19) ─────────────────────────────────────
   *
   * The screen the whole redesign is aimed at. Second-day return is 6.3%:
   * 118 of 126 people who ever rendered did it on one day. The old result
   * screen's primary actions were Save and Share — both of which end the
   * session — and the way back into the product was a metadata table and a
   * bottom tab.
   *
   * The primary next action is now "same room, another style": four
   * thumbnails that re-run the generation the user has already paid
   * attention to, with the photo and room type they already chose.
   *
   * 🔴 Everything above this line — the prompt ladder, the rating gate, the
   * dwell timer, the output signals — is unchanged. Only the layout moved.
   *
   * v3 (2026-10-10): the four thumbnails are now one row (two styles,
   * Reference, "+") under the video card; the framed design comes first.
   */

  const afterUrl = currentOutput ? getOutputImageUrl(job.id, currentOutput) : undefined;
  const beforeUrl = job.inputFile?.id ? getFileDownloadUrl(job.inputFile.id) : "";
  // The presigned URL changes on every read of the job (each focus re-reads
  // it); keyed by id, the picture is not fetched again and does not flash.
  // 4.0.0: the clean copy a purchase reveals has its own key (outputCacheKey)
  // — under the old one the cache would answer with the stamped picture.
  const afterKey = currentOutput?.id ? outputCacheKey(currentOutput) : undefined;
  const beforeKey = job.inputFile?.id ? `input-${job.inputFile.id}` : undefined;
  const kicker = [catalogLabel("style", job.designStyleName), catalogLabel("room", job.roomTypeName)]
    .filter(Boolean)
    .join(" · ")
    .toLocaleUpperCase(i18n.language);
  const showRestyle = studioPhotoFileId != null && studioPhotoFileId === job.inputFile?.id;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: U.ground }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: theme.v2Layout.gutterWide, paddingBottom: 24 }}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", paddingTop: 4, paddingBottom: 16, gap: 8 }}>
          <HeaderButton icon="chevron-back" label={t("common.back")} onPress={() => router.back()} />
          <Text
            style={{ ...theme.v2.kicker, color: U.inkMuted, flex: 1, textAlign: "center" }}
            numberOfLines={1}
          >
            {kicker}
          </Text>
          <HeaderButton
            icon={favorited ? "heart" : "heart-outline"}
            label={t("gallery.filter_favorites")}
            tint={favorited ? U.accentBright : undefined}
            selected={favorited}
            onPress={handleFavorite}
          />
          <HeaderButton icon="ellipsis-horizontal" label={t("result.more_actions")} onPress={handleMore} />
        </View>

        {/* BEFORE / AFTER is the old slider's two pictures behind a pill; a
            tap on the picture or ⤢ is the same fullscreen viewer (and the
            same "fullscreen" value signal) as before. */}
        {beforeUrl && afterUrl ? (
          <ShareCard
            ref={shareCardRef}
            beforeUrl={beforeUrl}
            beforeHeaders={authHeaders}
            beforeCacheKey={beforeKey}
            afterUrl={afterUrl}
            afterCacheKey={afterKey}
            beforeLabel={t("result.before")}
            afterLabel={t("result.after")}
            onBeforeLoad={() => { cardLoaded.current.before = beforeKey; }}
            onAfterLoad={() => { cardLoaded.current.after = afterKey; }}
          />
        ) : null}
        <ResultFrame
          beforeUrl={beforeUrl}
          beforeHeaders={authHeaders}
          beforeCacheKey={beforeKey}
          afterUrl={afterUrl}
          afterCacheKey={afterKey}
          height={FRAME_HEIGHT}
          reduceMotion={reduceMotion}
          onOpen={openFullscreen}
          onArrived={handleArrived}
          onRemoveWatermark={offerWatermarkRemoval ? handleRemoveWatermark : undefined}
        />

        {/* Back from the purchase the pill opened. "Removed" only when the server
            says this picture is clean; while a promised clean copy is still on
            its way, nothing — the picture itself is about to say it. */}
        {resumeWatermark && !cleanPending ? (
          <View style={{ marginTop: 12, marginBottom: -10 }}>
            <ResumeNote
              text={t(currentOutput?.watermarked === false ? "result.watermark_removed" : "result.watermark_new_clean")}
            />
          </View>
        ) : null}

        <Rise shown={actionsShown} index={0} reduceMotion={reduceMotion} style={{ flexDirection: "row", gap: 12, marginTop: 16 }}>
          <Pressable
            onPress={handleDownload}
            disabled={isDownloading}
            accessibilityRole="button"
            accessibilityLabel={t("result.save")}
            accessibilityState={{ disabled: isDownloading, busy: isDownloading }}
            style={{ flex: 2, opacity: isDownloading ? 0.7 : 1 }}
          >
            <LinearGradient
              colors={[U.accentBright, U.accent]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                height: 56, borderRadius: theme.v2Layout.radius.button,
                flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
              }}
            >
              {isDownloading ? (
                <ActivityIndicator size="small" color={U.buttonInk} />
              ) : (
                <>
                  <Ionicons name="download-outline" size={20} color={U.buttonInk} />
                  <Text style={{ ...theme.v2.button, color: U.buttonInk }} numberOfLines={1}>
                    {t("result.save")}
                  </Text>
                </>
              )}
            </LinearGradient>
          </Pressable>
          <Pressable
            onPress={handleShare}
            disabled={isSharing}
            accessibilityRole="button"
            accessibilityLabel={t("result.share")}
            accessibilityState={{ disabled: isSharing, busy: isSharing }}
            style={{
              flex: 1, height: 56, borderRadius: theme.v2Layout.radius.button,
              backgroundColor: U.surface, borderWidth: 1, borderColor: U.lineNeutral,
              flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
              opacity: isSharing ? 0.7 : 1,
            }}
          >
            {isSharing ? (
              <ActivityIndicator size="small" color={U.inkMuted} />
            ) : (
              <>
                <Ionicons name="share-outline" size={18} color={U.ink} />
                <Text style={{ ...theme.v2.row, color: U.ink }} numberOfLines={1}>
                  {t("result.share")}
                </Text>
              </>
            )}
          </Pressable>
        </Rise>

        {/* Shop this look. 4.0.0 put it last on the screen, under five actions, and it
            went unseen: one piece saved and none opened in the 30 days to 8 Dec. 4.1.0
            (owner): directly under Save and Share, as one swipeable row of pieces — a fixed
            height, so the list arriving moves what is under it once and by a known amount.
            Still absent unless the design has a list; a chain job (upscale, expand) has
            none of its own and its input is not a room. */}
        {!isChainJob && !job.parentJobId && (
          <Rise shown={actionsShown} index={1} reduceMotion={reduceMotion}>
            <ShopTheLook jobId={job.id} inputFileId={job.inputFile?.id ?? null} fresh={justMade} />
          </Rise>
        )}

        {/* 🔴 Static styles on every Pressable here, never `style={({ pressed }) => …}`: in this
            app's NativeWind setup the function form was dropped whole on the v3 rows (simulator,
            10 Oct) — no background, no row layout. */}
        {/* Bring it to life (V183), now "Walk through it". Hidden on an
            upscale: the backend makes clips from original renders only (Kling
            reads the frame at its own size). The resume note is the one the
            paywall left when it was opened from here. */}
        {!isAlreadyUpscaled && (
          <Rise shown={actionsShown} index={2} reduceMotion={reduceMotion} style={{ marginTop: 16 }}>
            {resumeVideo && (
              <View style={{ marginBottom: 10 }}>
                <ResumeNote text={t("resume.video", { cta: t("result.video_walk_title") })} />
              </View>
            )}
            <WalkThroughCard
              state={videoState}
              cost={videoCost}
              locked={!videoFeatureEnabled}
              busy={videoSubmitting || restyling}
              pushGranted={pushGranted}
              thumbUrl={afterUrl}
              thumbCacheKey={afterKey}
              reduceMotion={reduceMotion}
              onPress={handleVideo}
            />
          </Rise>
        )}

        {/* New design, under the clip card too (owner, 11 Oct): the "…" menu
            keeps it, but the next room should not hide behind a menu. Back to
            Studio's first screen. */}
        <Rise shown={actionsShown} index={3} reduceMotion={reduceMotion} style={{ marginTop: 12 }}>
          <Pressable
            onPress={handleNewDesign}
            accessibilityRole="button"
            accessibilityLabel={t("result.new_design")}
            style={{
              height: 52, borderRadius: theme.v2Layout.radius.button,
              borderWidth: 1, borderColor: U.accent,
              flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
            }}
          >
            <Ionicons name="add" size={20} color={U.accentBright} />
            <Text style={{ ...theme.v2.row, color: U.accentBright }} numberOfLines={1}>
              {t("result.new_design")}
            </Text>
          </Pressable>
        </Rise>

        {/* "Same room, another style" re-runs the STUDIO's photo with a new
            style. Opened from the gallery, this render's photo may not be
            the one the studio holds any more — the row would then render
            a different room and charge for it. So it shows only when the
            two match, which is always true straight after a generation. */}
        {/* 4.2.0 — the locked preview: this room in one more style, already made. The server decides who gets
            one (a never-paying account, once); for everyone else the card renders nothing. */}
        {!job.parentJobId && job.jobType !== "VIDEO" && (
          <Rise shown={actionsShown} index={4} reduceMotion={reduceMotion} style={{ marginTop: 16 }}>
            <LockedPreviewCard
              jobId={job.id}
              fresh={showRestyle}
              onUnlocked={(id) => {
                fetchBalance().catch(() => {});
                router.push(`/result/${id}` as never);
              }}
              onNeedCredits={(style) =>
                router.push(`/paywall?source=LOCKED_PREVIEW${style ? `&style=${encodeURIComponent(style)}` : ""}` as never)
              }
            />
          </Rise>
        )}

        {showRestyle && (
          <Rise shown={actionsShown} index={4} reduceMotion={reduceMotion} style={{ marginTop: 16 }}>
            {resumeRestyle && (
              <View style={{ marginBottom: 10 }}>
                <ResumeNote text={t("resume.restyle")} />
              </View>
            )}
            <AnotherStyleRow
              seasonal={seasonalJob}
              currentStyleCode={
                designStyles.find((s) => s.name === job.designStyleName)?.code ?? null
              }
              cost={restyleCost}
              outOfCredits={restyleCost != null && balanceNow < restyleCost}
              onPick={handleRestyle}
              onLocked={() => {
                track("result_restyle_tapped", { style: null, seasonal: seasonalJob, door: "reference_locked" });
                router.push("/paywall?source=RESULT_STYLE" as never);
              }}
              referenceLocked={referenceLocked}
              onReference={handleReference}
              // Every other style: the composer, the same photo still loaded.
              onMore={() => {
                track("result_restyle_tapped", { style: null, seasonal: seasonalJob, door: "more" });
                hideResumeRestyle();
                if (seasonOver) return openAsRedesign(null);
                // Not a push from here: that stacks a second tab navigator
                // (see utils/tabNavigation). The studio still holds this photo.
                backToStudioThen("/studio/composer");
              }}
              busy={restyling || videoSubmitting}
              pendingCode={restyleCode}
            />
          </Rise>
        )}

      </ScrollView>

      {/* ── Tam ekran, yakınlaştırılabilir ────────────────────────────────
          Modal, çünkü kapanınca altındaki ekran olduğu gibi duruyor:
          kaydırıcının bırakıldığı yer, seçili stil, kaydırma konumu.
          🔴 GestureHandlerRootView modalın İÇİNDE olmak zorunda — iOS'ta
          Modal ayrı bir native görünüm hiyerarşisine çiziliyor ve kökteki
          sarmalayıcı oraya ulaşmıyor; onsuz pinch/pan sessizce ölü kalır. */}
      <Modal
        visible={fullscreenUrl !== null}
        animationType="fade"
        transparent={false}
        statusBarTranslucent
        onRequestClose={() => setFullscreenUrl(null)}
      >
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#000" }}>
          <StatusBar barStyle="light-content" />
          {fullscreenUrl && (
            <ZoomableImage uri={fullscreenUrl} style={{ flex: 1 }} />
          )}
          <Pressable
            onPress={() => setFullscreenUrl(null)}
            hitSlop={14}
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
            style={{
              position: "absolute",
              top: 58,
              right: 18,
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: U.photoChrome,
              borderWidth: 1,
              borderColor: U.photoChromeBorder,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="close" size={20} color="#fff" />
          </Pressable>
        </GestureHandlerRootView>
      </Modal>
      {/* "How did you hear about us?" — back on the result screen (3.0.2).
          The 19 September redesign dropped the sheet and nothing replaced it:
          one answer in the 60 days to 5 November, so every channel that is
          not Search Ads (the videos, the site, a friend) stays unreadable.
          It takes the LAST turn: the rating has had its moment and the
          account ask is not up. Second result or later, once per identity
          (the sheet keeps that flag itself). */}
      <SourceSheet
        enabled={
          outputs.length > 0 && successCount >= 2 && ratingTurn === "clear" && !accountAskOnScreen
          && fullscreenUrl == null && !menuOpen
        }
      />
    </SafeAreaView>
  );
}
