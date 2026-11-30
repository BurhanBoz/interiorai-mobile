import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheet } from "@/components/studio/BottomSheet";
import { theme } from "@/config/theme";

const U = theme.umber;

/**
 * "Are you sure?" as a sheet, in the app's own surface (4.0.0).
 *
 * <p>For a choice that takes something away from OTHER people — a shared link
 * that stops working for everyone holding it — where a system alert's two
 * words are not enough room to say what will happen. The action that undoes
 * nothing is the gold one; the one that removes is plain text under it, so the
 * easy tap is the safe tap.
 *
 * <p>Mount it to show it (the sheet slides in on mount, as every BottomSheet
 * does); `busy` keeps it up, with a spinner, while the request is out.
 */
export function ConfirmSheet({
    title, body, confirmLabel, keepLabel, busy, onConfirm, onClose,
}: {
    title: string;
    body: string;
    /** The action that goes through with it. */
    confirmLabel: string;
    /** The action that backs out. */
    keepLabel: string;
    busy: boolean;
    onConfirm: () => void;
    onClose: () => void;
}) {
    const insets = useSafeAreaInsets();
    return (
        <BottomSheet onClose={busy ? () => {} : onClose}>
            <View
                accessibilityViewIsModal
                style={{
                    paddingHorizontal: theme.v2Layout.gutterWide, paddingTop: 26,
                    paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 10,
                }}
            >
                <Text accessibilityRole="header" style={{ ...theme.v2.displayXS, color: U.ink }}>{title}</Text>
                <Text style={{ ...theme.v2.rowQuiet, fontSize: 14, lineHeight: 20, color: U.inkMuted }}>{body}</Text>

                <Pressable
                    onPress={onClose}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={keepLabel}
                    style={{
                        height: 52, marginTop: 10, borderRadius: theme.v2Layout.radius.button,
                        backgroundColor: U.buttonFill, alignItems: "center", justifyContent: "center",
                        opacity: busy ? 0.5 : 1,
                    }}
                >
                    <Text style={{ ...theme.v2.button, color: U.buttonInk }} numberOfLines={1}>{keepLabel}</Text>
                </Pressable>
                <Pressable
                    onPress={onConfirm}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={confirmLabel}
                    accessibilityState={{ disabled: busy, busy }}
                    style={{ height: 48, alignItems: "center", justifyContent: "center" }}
                >
                    {busy ? (
                        <ActivityIndicator size="small" color={U.inkMuted} />
                    ) : (
                        <Text style={{ ...theme.v2.row, color: theme.color.danger }} numberOfLines={1}>{confirmLabel}</Text>
                    )}
                </Pressable>
            </View>
        </BottomSheet>
    );
}
