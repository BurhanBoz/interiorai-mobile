import * as Haptics from "expo-haptics";
import { useStudioStore } from "@/stores/studioStore";
import { useCatalogStore } from "@/stores/catalogStore";
import { getFileDownloadUrl } from "@/services/files";
import { backToStudioThen } from "@/utils/tabNavigation";
import { seasonOfTheme } from "@/components/studio/seasonMedia";
import type { DesignMode } from "@/types/api";

/** The modes a room can be restyled in from outside the studio; anything else lands on Redesign. */
const RESTYLE_MODES: DesignMode[] = ["REDESIGN", "EMPTY_ROOM", "OUTDOOR", "SEASONAL"];

/**
 * "Another style on this room": the composer with that photo already in and its room
 * pre-selected, the style left open. The mode is the room's own (an outdoor room restyles as
 * one, a seasonal room while its season is open); anything else lands on Redesign.
 *
 * <p>One helper for the gallery's group button and the room screen's, so the two doors
 * cannot drift into opening the composer in two slightly different states. The catalogue
 * is read at the moment of the tap rather than subscribed to: a room type that is not in
 * it (retired, or the catalogue not loaded yet) leaves the choice open on the composer.
 */
export function restyleRoom(room: {
    inputFileId: string;
    designMode: DesignMode | null | undefined;
    roomTypeName: string | null | undefined;
    /** The theme or style it was last made in: tells whether its season is still open. */
    designStyleName?: string | null;
}) {
    Haptics.selectionAsync();
    const st = useStudioStore.getState();
    st.replacePhoto({ uri: getFileDownloadUrl(room.inputFileId), fileId: room.inputFileId });
    const own: DesignMode = room.designMode && RESTYLE_MODES.includes(room.designMode)
        ? room.designMode : "REDESIGN";
    // A Christmas room after Christmas: the composer had no theme to offer and could not go on (5.0.0).
    const season = own === "SEASONAL"
        ? seasonOfTheme(useCatalogStore.getState().seasons, room.designStyleName) : null;
    const mode: DesignMode = own === "SEASONAL" && !season ? "REDESIGN" : own;
    st.setMode(mode);
    st.setSeasonCode(season?.code ?? null);
    st.setRoomType(useCatalogStore.getState().roomTypes.find((r) => r.name === room.roomTypeName) ?? null);
    st.setDesignStyle(null);
    backToStudioThen("/studio/composer");
}
