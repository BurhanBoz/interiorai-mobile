import api from "./api";
import type {
    PageResponse, RoomDetail, RoomSummary, ShareSummary, ShopCategory, ShopItem,
} from "@/types/api";

/**
 * "My Home" (4.0.0): a room is one input photo and everything made from it —
 * its designs, the pieces saved from them, and the vote a friend was sent.
 *
 * <p>The app knows a room by its PHOTO (`inputFileId`): that is what a job
 * carries and what the gallery groups by. The server's row is created the
 * first time the room is asked for, so by-file is the way in; every write
 * then takes the room id it answered with.
 */
export async function listRooms(page = 0, size = 50): Promise<PageResponse<RoomSummary>> {
    const { data } = await api.get<PageResponse<RoomSummary>>("/api/rooms", {
        params: { page, size },
    });
    return data;
}

/** Creates the room row if it does not exist yet; 404 when the photo is not the caller's. */
export async function getRoomByFile(inputFileId: string): Promise<RoomDetail> {
    const { data } = await api.get<RoomDetail>(`/api/rooms/by-file/${inputFileId}`);
    return data;
}

/** @param name 1–60 characters, or null to go back to the room type's name. */
export async function renameRoom(roomId: string, name: string | null): Promise<RoomSummary> {
    const { data } = await api.put<RoomSummary>(`/api/rooms/${roomId}`, { name });
    return data;
}

/** Idempotent on (room, label): saving the same piece twice returns the same row. */
export async function saveShopItem(
    roomId: string,
    item: { label: string; category: ShopCategory | null; jobId: string | null },
): Promise<ShopItem> {
    const { data } = await api.post<ShopItem>(`/api/rooms/${roomId}/shop-items`, item);
    return data;
}

export async function removeShopItem(roomId: string, itemId: string): Promise<void> {
    await api.delete(`/api/rooms/${roomId}/shop-items/${itemId}`);
}

/** Opens a vote on two to four of the room's outputs; replaces any open one. */
export async function createShare(roomId: string, outputIds: string[]): Promise<ShareSummary> {
    const { data } = await api.post<ShareSummary>(`/api/rooms/${roomId}/share`, { outputIds });
    return data;
}

/** Revokes the link; the public page answers 404 from then on. */
export async function revokeShare(roomId: string): Promise<void> {
    await api.delete(`/api/rooms/${roomId}/share`);
}
