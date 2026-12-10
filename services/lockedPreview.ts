import api from "./api";

/**
 * The locked preview of a finished design (4.2.0, frame-backend V210): the same room once more in another
 * style, made by the server and shown blurred under a lock. `jobId` is always the design the user made.
 * While it is locked the server sends its style, its price and one blurred picture — never the design.
 */
export type LockedPreview = {
    status: "NONE" | "PENDING" | "READY" | "UNLOCKED" | "FAILED";
    styleCode?: string;
    styleName?: string;
    /** Credits to unlock; present only while READY. */
    cost?: number;
    /** The design it became; present only once UNLOCKED. */
    jobId?: string;
};

const path = (jobId: string) => `/api/jobs/${jobId}/locked-preview`;

/** Asks for the preview; the server starts one only for an account that may have it. Can take a minute. */
export async function ensureLockedPreview(jobId: string): Promise<LockedPreview> {
    const { data } = await api.post<LockedPreview>(path(jobId), undefined, { timeout: 180_000 });
    return data;
}

export async function getLockedPreview(jobId: string): Promise<LockedPreview> {
    const { data } = await api.get<LockedPreview>(path(jobId));
    return data;
}

export async function markLockedPreviewSeen(jobId: string): Promise<void> {
    await api.post(`${path(jobId)}/seen`);
}

/** Charges the price of a design and hands it over. Still READY in the answer means the wallet could not pay. */
export async function unlockLockedPreview(jobId: string): Promise<LockedPreview> {
    const { data } = await api.post<LockedPreview>(`${path(jobId)}/unlock`);
    return data;
}

/** The blurred picture as a data URI (the endpoint needs the session, so a plain image URL would not load). */
export async function lockedPreviewImage(jobId: string): Promise<string | null> {
    try {
        const { data } = await api.get<Blob>(`${path(jobId)}/image`, { responseType: "blob" });
        return await new Promise<string | null>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(data);
        });
    } catch {
        return null;
    }
}
