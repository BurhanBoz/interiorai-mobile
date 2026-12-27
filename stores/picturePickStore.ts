import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getPictureOptions } from "@/services/catalog";
import { track } from "@/services/analytics";
import type { DesignMode, ImageModelOption, ImageSizeOption } from "@/types/api";

/**
 * Which model draws the design ("Classic" / "New") and how large it is (2K / 4K) — 4.5.0, the
 * website's two switches on iPhone.
 *
 * <p><b>The server decides everything.</b> What may be picked, its English name and what it costs on
 * top of the design come from GET /api/catalog/picture-options; an empty or one-item list means the
 * switch is not drawn and nothing is sent. The answer is kept for this launch only, never on disk:
 * a switch the server has closed must not come back from a cache with an old price on it.
 *
 * <p><b>The choice is remembered</b> across designs and launches (the two codes are on disk). A
 * remembered code the server no longer offers falls back to the first one, without forgetting it.
 */
interface PicturePickState {
    models: ImageModelOption[];
    sizes: ImageSizeOption[];
    /** "" = Classic. Persisted. */
    modelCode: string;
    /** null = never touched, the server's first size. Persisted. */
    sizeCode: string | null;
    /** Asks the server again; a failed call leaves what this launch already knows. */
    refresh: () => Promise<void>;
    pickModel: (code: string) => void;
    pickSize: (code: string) => void;
}

let inFlight: Promise<void> | null = null;

export const usePicturePickStore = create<PicturePickState>()(
    persist(
        (set) => ({
            models: [],
            sizes: [],
            modelCode: "",
            sizeCode: null,

            refresh: () => {
                if (inFlight) return inFlight;
                const asked = (async () => {
                    try {
                        const o = await getPictureOptions();
                        set({ models: o.imageModels ?? [], sizes: o.imageSizes ?? [] });
                    } catch {
                        // A server without the endpoint, or no network: no switches, the design is ordered as before.
                    } finally {
                        inFlight = null;
                    }
                })();
                inFlight = asked;
                return asked;
            },
            pickModel: (modelCode) => {
                track("picture_model_picked", { model: modelCode || "classic" });
                set({ modelCode });
            },
            pickSize: (sizeCode) => {
                track("picture_size_picked", { size: sizeCode });
                set({ sizeCode });
            },
        }),
        {
            name: "picture-pick-store",
            storage: createJSONStorage(() => AsyncStorage),
            version: 1,
            partialize: (s) => ({ modelCode: s.modelCode, sizeCode: s.sizeCode }),
        },
    ),
);

/** What the server will be asked for, and what it adds to the design's price. */
export interface PicturePick {
    model: ImageModelOption | null;
    size: ImageSizeOption | null;
    extraCredits: number;
}

const NOTHING: PicturePick = { model: null, size: null, extraCredits: 0 };

/**
 * The pick as it applies to one order — the same answer for the price on the button and for the
 * request (useCreditCost, useGenerate). Never for Magic Edit or several pictures at once: the server
 * ignores a pick there (PicturePick.of) and charges nothing for it.
 */
export function pickFor(
    s: Pick<PicturePickState, "models" | "sizes" | "modelCode" | "sizeCode">,
    mode: DesignMode,
    numOutputs: number,
): PicturePick {
    if (mode === "INPAINT" || numOutputs > 1) return NOTHING;
    const model = s.models.length > 1
        ? s.models.find((m) => m.code === s.modelCode) ?? s.models[0] : null;
    const size = s.sizes.length > 1
        ? s.sizes.find((x) => x.code === s.sizeCode) ?? s.sizes[0] : null;
    return { model, size, extraCredits: (model?.extraCredits ?? 0) + (size?.extraCredits ?? 0) };
}
