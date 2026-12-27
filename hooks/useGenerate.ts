import { useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Crypto from "expo-crypto";
import { useStudioStore } from "@/stores/studioStore";
import { useCreditStore } from "@/stores/creditStore";
import { pickFor, usePicturePickStore } from "@/stores/picturePickStore";
import { useCreditCost } from "@/hooks/useCreditCost";
import { createJob } from "@/services/jobs";
import { usePendingGenerationStore } from "@/stores/pendingGenerationStore";
import { aspectRatioFor } from "@/hooks/useImagePicker";
import { track } from "@/services/analytics";
import { currentTrialState } from "@/hooks/useTrialState";
import { useTrialLimitStore } from "@/stores/trialLimitStore";
import type { CatalogItemResponse, DesignMode } from "@/types/api";

/**
 * The generate action: validate, check the wallet, submit, navigate.
 *
 * <p>This is the money path. It was lifted out of the Review screen when that
 * screen was folded into Options (P2-8) and **moved verbatim** — every branch,
 * every alert, the idempotency-key lifecycle and the status-code mapping are
 * the code that had been running in production, not a re-implementation of it.
 * Rewriting a flow that reserves credits in order to relocate it is how
 * double-charges get shipped.
 *
 * <p>The two fail-fast gates matter for the same reason: the backend enforces
 * both, but only after reserving credits, so checking here is what keeps a
 * missing reference image from costing the user anything.
 *
 * <p>Idempotency: the key is minted on the first attempt and reused on retry,
 * then released ONLY on success. A retap after a transient error therefore
 * replays the same key and the backend returns the existing job instead of
 * starting — and charging for — a second one.
 */
/**
 * The idempotency key of the request in flight, shared by every useGenerate — module scope, not a ref. Since
 * 2026-10-05 the create call finishes on the progress screen, and its Retry belongs to a different hook instance:
 * with a per-instance ref, a request that succeeded on the server but lost its answer would be retried under a new
 * key and charged twice.
 */
const idempotencyKeyRef: { current: string | null } = { current: null };

/**
 * How many times a create call whose answer never arrived is sent again, under the same key.
 *
 * <p>2026-10-05, owner's TestFlight runs (jobs 3ed94459, 3e71f11d): Generate, then the app to the background. The
 * create call is held open while Claude writes the plan (26-37 s); iOS suspends the app and the connection with it,
 * so the answer never lands. The server had made the job and the render finished — but the screen said "Something
 * went wrong", and only Try Again (same key, "Idempotent hit" in the log 1.5-3 min later) showed the finished room.
 *
 * <p>Sending it again is safe: a finished key returns its job; a key still being worked on by the first request
 * clashes on the unique index and JobsController answers with the first request's job; the provider call is
 * after-commit, so a request that loses that race never renders or charges anything.
 */
const MAX_REPLAYS = 4;

/** Resolves once the app is in the foreground — a request sent from the background is suspended again. */
function untilActive(): Promise<void> {
  if (AppState.currentState === "active") return Promise.resolve();
  return new Promise((resolve) => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        sub.remove();
        resolve();
      }
    });
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What a caller that has just changed the studio hands in, because this closure cannot see it yet. */
export type GenerateOverrides = {
  designStyle?: CatalogItemResponse | null;
  roomType?: CatalogItemResponse | null;
  mode?: DesignMode;
  maskFileId?: string;
  /** "" sends no prompt. */
  prompt?: string;
  /** Replace the current screen with the progress screen instead of pushing it. */
  replace?: boolean;
  /** Which screen asked, for `generation_started`. Not sent to the server. */
  from?: "composer" | "result_restyle" | "smart_edit" | "retry";
};

/** @param forMode what this screen orders, when that is not the studio's mode yet — see useCreditCost. */
export function useGenerate(forMode?: DesignMode) {
  const { t } = useTranslation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** Set synchronously on the first tap; see {@link handleGenerate}. */
  const inFlightRef = useRef(false);

  const photo = useStudioStore((s) => s.photo);
  const roomType = useStudioStore((s) => s.roomType);
  const designStyle = useStudioStore((s) => s.designStyle);
  const modeFromStore = useStudioStore((s) => s.mode);
  const qualityTier = useStudioStore((s) => s.qualityTier);
  const speedMode = useStudioStore((s) => s.speedMode);
  const numOutputs = useStudioStore((s) => s.numOutputs);
  const preserveLayout = useStudioStore((s) => s.preserveLayout);
  const promptFromStore = useStudioStore((s) => s.prompt);
  const noteFromStore = useStudioStore((s) => s.note);
  const negativePrompt = useStudioStore((s) => s.negativePrompt);
  const colorPalette = useStudioStore((s) => s.colorPalette);
  const seed = useStudioStore((s) => s.seed);
  const strength = useStudioStore((s) => s.strength);
  const guidanceScale = useStudioStore((s) => s.guidanceScale);
  const referencePhoto = useStudioStore((s) => s.referencePhoto);
  const maskFromStore = useStudioStore((s) => s.maskFileId);
  const extraStyleRefs = useStudioStore((s) => s.extraStyleRefs);
  const objectRefs = useStudioStore((s) => s.objectRefs);

  const balance = useCreditStore((s) => s.balance);
  const fetchBalance = useCreditStore((s) => s.fetchBalance);
  const { cost } = useCreditCost(forMode);

    /**
     * @param overrides.designStyle the style to render with, when the caller
     *   has just chosen one.
     *
     *   🔴 Why this exists (2026-09-25): the result screen's "same room,
     *   another style" strip called setDesignStyle(style) and then
     *   generate(). But this function closes over the designStyle of the
     *   render it was created in — a zustand set() does not reach an
     *   already-built closure — so the request carried the OLD style. Tapping
     *   "Scandinavian" re-rendered the Minimalist room the user was already
     *   looking at and charged for it (job 2ea3dec5 in production: MINIMALIST,
     *   a style the strip never offers on a Minimalist render). The caller now
     *   hands the style in; everything else still comes from the studio.
     */
    const run = async (overrides?: GenerateOverrides) => {
      const style = overrides?.designStyle ?? designStyle;
      // Same closure problem as the style above, for Magic Edit's Remove (2.4.1): it saves the
      // mask and generates in the same tap, so the mask id, the mode and the cleared prompt
      // must come in by hand — the store's new values are not in this closure yet.
      const room = overrides?.roomType ?? roomType;
      const mode = overrides?.mode ?? modeFromStore;
      const maskFileId = overrides?.maskFileId ?? maskFromStore;
      // Two texts, never mixed: Magic Edit's "what should appear here" belongs to its painted area,
      // the note to a whole design. One field for both sent "emerald velvet sofa" with the next redesign.
      const prompt = overrides?.prompt !== undefined ? overrides.prompt
        : mode === "INPAINT" ? promptFromStore : noteFromStore.trim();
      // Read at the tap, not from the render: the same answer the price on the button was made of.
      const pick = pickFor(usePicturePickStore.getState(), mode, numOutputs);
      if (!photo?.fileId || !room?.id || !style?.id) {
        Alert.alert(
          "Missing Info",
          "Please complete all steps before generating.",
        );
        return;
      }

      // STYLE_TRANSFER gate — backend enforces the same rule but fails after
      // reserving credits. Block here so the user lands back on the reference
      // capture screen instead of seeing a generic 400.
      if (mode === "STYLE_TRANSFER" && !referencePhoto?.fileId) {
        Alert.alert(
          t("studio.mode_style_transfer"),
          t("studio.style_transfer_requires_reference"),
        );
        router.push("/studio/style-transfer");
        return;
      }

      // INPAINT gate — same fail-fast rationale (backend V37 rejects mask-less
      // INPAINT). Send the user to the drawing screen instead of a generic 400.
      if (mode === "INPAINT" && !maskFileId) {
        Alert.alert(
          t("studio.mode_inpaint"),
          t("studio.smart_edit_mask_required"),
        );
        router.push("/studio/smart-edit");
        return;
      }

      if (balance < cost) {
        // 4.3.0: inside a free trial the answer is not the paywall. The trial came with a set number
        // of designs; the sheet says when the plan's full credits arrive and offers the two things
        // that give credits today. It charges nothing by itself.
        if (currentTrialState().inTrial) {
          useTrialLimitStore.getState().open();
          return;
        }
        // The wallet is empty and the user's thumb is on Generate: the single
        // highest-intent moment in the app. It used to open a dead-end
        // interstitial; it now opens the paywall with its own placement, plans
        // first and a one-time pack beneath them.
        // resume: after a purchase, the screen this came from says "carry on"
        // beside its button (useResumeNote) — it does not generate by itself.
        // A style tapped under a finished design (4.2.0): the paywall names it — "this room in Japandi".
        router.push({
          pathname: "/paywall",
          params: {
            source: "CREDITS_EXHAUSTED", resume: "GENERATE",
            ...(overrides?.from === "result_restyle" && style?.code ? { style: style.code } : {}),
          },
        });
        return;
      }

      // Mint the idempotency key on first attempt; reuse on retry. Cleared
      // in the success path below so a *new* generate intent gets its own key.
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = Crypto.randomUUID();
      }

      // Generate opens the progress screen at once and the request finishes there
      // (pendingGenerationStore): the plan Claude writes before the server answers
      // takes 40-75 s, too long to hold the user on a frozen composer.
      // 4.1.0 — a generation was asked for and the wallet could pay: the event the funnel
      // was missing between "saw the composer" and a job row. Codes only. Analytics never
      // throws (services/analytics), so nothing here can stand between the tap and the job.
      track("generation_started", {
        mode,
        style: style.code ?? null,
        room: room.code ?? null,
        preserve_layout: preserveLayout,
        pieces: mode === "INPAINT" ? 0 : objectRefs.length,
        has_palette: Boolean(colorPalette),
        // Whether a note was written, never what it says.
        has_note: mode !== "INPAINT" && Boolean(prompt),
        model: pick.model ? pick.model.code || "classic" : null,
        size: pick.size?.code ?? null,
        from: overrides?.from ?? "composer",
      });

      const pendingId = Crypto.randomUUID();
      const pending = usePendingGenerationStore.getState();
      pending.start(pendingId);
      const progress = `/generation/progress?pending=${pendingId}`;
      if (overrides?.replace) router.replace(progress as any);
      else router.push(progress as any);

      setIsSubmitting(true);
      try {
        // Snap the source photo's dimensions to a canonical Replicate
        // aspect ratio. When provided this takes priority over the backend's
        // room-type default (`TemplateInputResolverImpl.resolveAspectRatio`),
        // which is what we want — the photo the user just shot is the
        // ground truth for proportions, not the average bathroom.
        const computedAspectRatio = aspectRatioFor(photo.width, photo.height);
        const body = {
          inputFileId: photo.fileId,
          roomTypeId: room.id,
          designStyleId: style.id,
          designMode: mode,
          qualityTier,
          speedMode,
          numOutputs,
          preserveLayout,
          prompt: prompt || undefined,
          negativePrompt: negativePrompt || undefined,
          colorPalette: colorPalette || undefined,
          seed,
          strength,
          guidanceScale,
          aspectRatio: computedAspectRatio,
          referenceFileId: referencePhoto?.fileId || undefined,
          maskFileId: mode === "INPAINT" ? maskFileId || undefined : undefined,
          // Sent only while the server offers them; the price is worked out there, never here.
          imageModel: pick.model?.code || undefined,
          resolution: pick.size?.code,
          // IO-2 "+" tiles — role-scoped by screen: extra STYLE refs exist
          // only on the ST screen, OBJECT refs only on free-form options.
          // The store clears them on mode/preserve changes, so what's here
          // is always valid for the current request shape.
          // Magic Edit never carries references: the backend refuses them on INPAINT.
          extraReferences: mode === "INPAINT" ? undefined : (() => {
            // V177 — a catalogue piece travels as catalogItemId, an uploaded
            // photo as fileId. The backend rejects a reference carrying both
            // or neither, so exactly one is sent per entry.
            const extras = [
              ...extraStyleRefs.map((r) => ({ fileId: r.fileId, role: "STYLE" as const })),
              ...objectRefs.map((r) =>
                r.catalogItemId
                  ? {
                      catalogItemId: r.catalogItemId,
                      role: "OBJECT" as const,
                      ...(r.placement ? { placement: r.placement } : {}),
                    }
                  : {
                      fileId: r.fileId,
                      role: "OBJECT" as const,
                      ...(r.placement ? { placement: r.placement } : {}),
                    },
              ),
            ];
            return extras.length > 0 ? extras : undefined;
          })(),
        };
        const key = idempotencyKeyRef.current ?? undefined;
        let job;
        for (let attempt = 0; ; attempt++) {
          try {
            job = await createJob(body, key);
            break;
          } catch (err: any) {
            // An HTTP answer is the server's verdict and is final. No answer means the request may well have
            // reached the server: wait for the foreground and ask again under the same key.
            if (err?.response || attempt >= MAX_REPLAYS) throw err;
            await untilActive();
            await sleep(1500 * (attempt + 1));
          }
        }

        // Success — release the key so the next generate intent gets a fresh
        // one. Note: we deliberately do NOT clear in catch/finally — if the
        // user retaps after a transient error, the same key replays and the
        // backend returns the existing (or already-failed) job idempotently.
        idempotencyKeyRef.current = null;

        // Refresh balance after credits are deducted
        fetchBalance();

        pending.resolve(pendingId, job.id);
      } catch (err: any) {
        const status = err?.response?.status;
        const msg =
          status === 402
            ? t("studio.insufficient_credits")
            : status === 429
              ? t("errors.rate_limit")
              : status >= 500
                ? t("errors.generic")
                : !err?.response
                  ? t("errors.network")
                  : t("errors.generic");
        pending.fail(pendingId, msg);
      } finally {
        setIsSubmitting(false);
      }
    };

    /**
     * One generate at a time, decided synchronously on the tap.
     *
     * <p>isSubmitting is React state: it disables the button only on the next
     * render, and a second tap that lands first runs generate() again — with
     * the same idempotency key. That reached production on 2026-09-25 20:39:
     * two POSTs 0.86 s apart; the first made the job and the second came back
     * a 500 (the backend now answers such a second request with the first's
     * job, but it should never have been sent). A ref is read and set in the
     * same tick, so the second tap finds the door already shut.
     */
    const handleGenerate = async (overrides?: GenerateOverrides) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        await run(overrides);
      } finally {
        inFlightRef.current = false;
      }
    };

  return { generate: handleGenerate, isSubmitting, cost, balance };
}
