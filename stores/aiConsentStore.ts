import { track } from "@/services/analytics";
import { sheetClosed } from "@/utils/sheetGone";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * AI-processing consent (App Store Guideline 5.1.2(i)).
 *
 * <p>Apple requires that BEFORE any personal data (the user's room photo,
 * mask/reference images, design choices) is sent to a third-party AI
 * service, the app must disclose WHAT is sent and TO WHOM, and obtain the
 * user's permission. This store is that gate.
 *
 * <p>Wiring: {@code useImagePicker.pickImage} awaits {@link request} before
 * opening the camera/gallery — the single choke-point every upload flow
 * (redesign, empty room, Magic Edit, Style Transfer reference) goes
 * through, so nothing can reach the network without consent.
 *
 * <p>Semantics: consent is asked ONCE and persisted with its timestamp
 * (audit trail). Declining does NOT persist a refusal — the feature simply
 * doesn't proceed, and the sheet appears again on the next attempt,
 * because without consent there is nothing else the generation flows can
 * legally do.
 *
 * <p>Versioned by WHO receives the photo: the persisted version is the
 * disclosure the user agreed to. v1 named Replicate; v2 (2.1.0, 2026-09-29)
 * names fal.ai, which now generates the images and videos. A v1 consent does
 * not cover a processor it never named, so a v1 user is asked once more
 * before their next upload — the "in-app notification" our privacy policy
 * promises for material changes. The v1 timestamp is kept for the audit
 * trail. v3 (2.3.0, 2026-10-05) names Google, whose Nano Banana 2 model fal.ai runs for most designs.
 * v4 (4.0.1, 2026-12-01) names OpenAI, whose GPT Image model fal.ai runs for Redesign, Empty Room and Cozy
 * Christmas. The backend routes a request to GPT Image only from this build on (AiAppVersionGate,
 * app.ai.gpt-image-min-app-version), so a v3 consent never covers a photo sent to OpenAI.
 * v5 (4.4.0 build 144, 2026-12-21) names ToAPIs (JINGSHU INTELLIGENT LIMITED, Hong Kong), which may pass GPT Image
 * designs on to OpenAI instead of fal.ai. A v4 consent does not cover it, so the user is asked once more.
 * v6 (4.5.0, 2026-12-27): ToAPIs may now also pass a photo to Google (Nano Banana 3, the "New" model) and a finished
 * design to MiniMax (room videos), and MiniMax is named for the first time. The backend offers the model choice from
 * this build on (app.picture-pick.min-app-version), so a v5 consent never covers a photo sent that way.
 * Bump the version whenever the recipients in `ai_consent.body_who`
 * change; never for wording alone. 5.0.0 (148) put a two-sentence `ai_consent.summary` in front and moved the long
 * text behind "Details": the recipients are the same, so v6 stands. The summary must keep naming every recipient and
 * the countries — keep it in step with `body_who`.
 */
interface AiConsentState {
    /** User accepted the AI-processing disclosure. Persisted. */
    granted: boolean;
    /** ISO timestamp of acceptance — audit trail. Persisted. */
    grantedAt: string | null;
    /** When an EARLIER version of the disclosure was accepted, if ever — audit trail. Persisted. */
    previousGrantedAt: string | null;
    /** Consent sheet visibility (session-only). */
    visible: boolean;
    /** Resolver of the in-flight request() promise (session-only). */
    resolver: ((ok: boolean) => void) | null;
    /**
     * The gate: resolves true immediately when consent was already given,
     * otherwise shows the sheet and resolves with the user's decision.
     */
    request: () => Promise<boolean>;
    accept: () => void;
    decline: () => void;
}

/** The disclosure's version — who receives the photo. See the comment above before changing it. */
const CONSENT_VERSION = 6;

export const useAiConsentStore = create<AiConsentState>()(
    persist(
        (set, get) => ({
            granted: false,
            grantedAt: null,
            previousGrantedAt: null,
            visible: false,
            resolver: null,

            request: () => {
                if (get().granted) return Promise.resolve(true);
                // A second caller while the sheet is open piggybacks on a
                // fresh promise; the previous resolver is answered false so
                // no caller is left hanging.
                get().resolver?.(false);
                return new Promise<boolean>((resolve) => {
                    set({ visible: true, resolver: resolve });
                });
            },

            accept: () => {
                const { resolver } = get();
                set({
                    granted: true,
                    grantedAt: new Date().toISOString(),
                    visible: false,
                    resolver: null,
                });
                // 4.1.0 — how many people the disclosure turns away was unknown.
                track("consent_answer", { answer: "accept", version: CONSENT_VERSION });
                sheetClosed();
                resolver?.(true);
            },

            decline: () => {
                const { resolver } = get();
                set({ visible: false, resolver: null });
                track("consent_answer", { answer: "decline", version: CONSENT_VERSION });
                sheetClosed();
                resolver?.(false);
            },
        }),
        {
            name: "ai-consent-store",
            storage: createJSONStorage(() => AsyncStorage),
            version: CONSENT_VERSION,
            // v1 → v2: fal.ai joined the recipients; v2 → v3: Google; v3 → v4: OpenAI; v4 → v5: ToAPIs; v5 → v6: MiniMax, and ToAPIs for Google (see the class comment).
            migrate: (persisted, fromVersion) => {
                const old = (persisted ?? {}) as { grantedAt?: string | null };
                if (fromVersion < CONSENT_VERSION) {
                    return { granted: false, grantedAt: null, previousGrantedAt: old.grantedAt ?? null };
                }
                return persisted as Partial<AiConsentState>;
            },
            // Only the durable facts — never the transient UI/promise state.
            partialize: (s) => ({
                granted: s.granted,
                grantedAt: s.grantedAt,
                previousGrantedAt: s.previousGrantedAt,
            }),
        },
    ),
);
