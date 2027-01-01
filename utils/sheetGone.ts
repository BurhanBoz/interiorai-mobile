/**
 * Wait until the sheet that was just closed has really left the screen.
 *
 * <p>The system photo picker is presented natively. iOS drops a presentation that starts while
 * one of our Modals is still going away, and expo-image-picker never hears about it: its promise
 * stays open, so the tile the person tapped spins for good and nothing else can be tapped. Until
 * 5.0.0 (147) the Photos permission prompt sat between the two and hid this; the library needs no
 * permission any more, so the wait has to be explicit.
 *
 * <p>A sheet reports its own closing ({@link sheetClosed}); whoever presents something native asks
 * for {@link whenSheetsAreGone} first. With no sheet closed lately the wait is zero.
 */
const LEAVE_MS = 700;
let closedAt = 0;

export const sheetClosed = (): void => {
    closedAt = Date.now();
};

export const whenSheetsAreGone = async (): Promise<void> => {
    const left = closedAt + LEAVE_MS - Date.now();
    if (left > 0) await new Promise<void>((resolve) => setTimeout(resolve, left));
};
