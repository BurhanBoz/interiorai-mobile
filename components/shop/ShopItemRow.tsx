import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { theme } from "@/config/theme";

const U = theme.umber;

/**
 * One piece of a look: what it is, a search for something like it, and
 * whether it is on the room's shopping list (4.0.0).
 *
 * <p>The same row on the result screen ("Shop this look") and on the room
 * screen ("Shopping list"); on the list every row is saved, so the bookmark
 * there is the way to take a piece off.
 *
 * <p>The label is the server's English phrase ("bouclé three-seat sofa"),
 * shown as it is — it is also the search that "Find similar" opens, and a
 * translated label over an English search would promise something the store
 * page does not show. Static styles on the Pressables: the function form is
 * dropped by this app's NativeWind setup.
 */
export function ShopItemRow({
    label, saved, busy, onOpen, onToggle,
}: {
    label: string;
    saved: boolean;
    /** The save / remove request for THIS row is out. */
    busy: boolean;
    onOpen: () => void;
    /** Omit to draw the row without a bookmark (nothing to save it to). */
    onToggle?: () => void;
}) {
    const { t } = useTranslation();
    const text = label ? label.charAt(0).toUpperCase() + label.slice(1) : "";
    return (
        <View
            style={{
                minHeight: 56, borderRadius: theme.v2Layout.radius.inline,
                backgroundColor: U.surface, borderWidth: 1, borderColor: U.lineNeutral,
                flexDirection: "row", alignItems: "center", gap: 8,
                paddingStart: 14, paddingEnd: 6, paddingVertical: 6,
            }}
        >
            <Text style={{ ...theme.v2.row, color: U.ink, flex: 1 }} numberOfLines={2}>{text}</Text>

            <Pressable
                onPress={onOpen}
                accessibilityRole="link"
                accessibilityLabel={`${t("shop.find_similar")}: ${text}`}
                hitSlop={{ top: 6, bottom: 6 }}
                style={{
                    minHeight: 36, paddingHorizontal: 12, borderRadius: theme.v2Layout.radius.pill,
                    backgroundColor: U.lineAccent, flexDirection: "row", alignItems: "center", gap: 6,
                }}
            >
                <Text style={{ ...theme.v2.captionStrong, fontSize: 12, lineHeight: 16, color: U.accentBright }} numberOfLines={1}>
                    {t("shop.find_similar")}
                </Text>
                <Ionicons name="open-outline" size={13} color={U.accentBright} />
            </Pressable>

            {onToggle ? (
                <Pressable
                    onPress={onToggle}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={`${t(saved ? "shop.remove" : "shop.save")}: ${text}`}
                    accessibilityState={{ selected: saved, disabled: busy, busy }}
                    style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                >
                    {busy ? (
                        <ActivityIndicator size="small" color={U.accentBright} />
                    ) : (
                        <Ionicons
                            name={saved ? "bookmark" : "bookmark-outline"}
                            size={20}
                            color={saved ? U.accentBright : U.inkMuted}
                        />
                    )}
                </Pressable>
            ) : null}
        </View>
    );
}
