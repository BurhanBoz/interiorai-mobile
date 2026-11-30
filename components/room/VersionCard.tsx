import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "@/config/theme";

const U = theme.umber;
const L = theme.v2Layout;

/**
 * One version of a room — a design made from its photo (4.0.0).
 *
 * <p>The gallery card's face (the picture, a short band, the style in serif)
 * with the date under it, because on this screen the versions are a timeline
 * of one room rather than a wall of rooms.
 *
 * <p>Two jobs, one card. Normally a tap opens the design. While the user is
 * choosing what to send a friend (`selecting`), the same tap picks it: a ring
 * and a check say so, and a card that cannot be added any more (four are
 * already chosen) dims. Static style object — the function form is dropped by
 * this app's NativeWind setup.
 */
export function VersionCard({
    width, height, imageUrl, cacheKey, title, caption, selecting, selected, full, onPress,
}: {
    width: number;
    height: number;
    /** Presigned; no auth header. */
    imageUrl: string;
    cacheKey: string;
    title: string;
    caption: string;
    selecting: boolean;
    selected: boolean;
    /** The selection is at its limit and this card is not part of it. */
    full: boolean;
    onPress: () => void;
}) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole={selecting ? "checkbox" : "button"}
            accessibilityLabel={[title, caption].filter(Boolean).join(", ")}
            accessibilityState={selecting ? { checked: selected, disabled: full } : undefined}
            style={{
                width, height,
                borderRadius: L.radius.card,
                overflow: "hidden",
                backgroundColor: U.sheetSurface,
                borderWidth: 2,
                borderColor: selecting && selected ? U.accentBright : "transparent",
                opacity: full ? 0.45 : 1,
            }}
        >
            <Image
                source={{ uri: imageUrl, cacheKey }}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
                transition={200}
            />
            <LinearGradient
                colors={theme.gradient.imageCaption}
                pointerEvents="none"
                style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 76 }}
            />
            <View pointerEvents="none" style={{ position: "absolute", left: 10, right: 10, bottom: 10 }}>
                <Text style={{ ...theme.text.title, fontSize: 15, lineHeight: 20, color: U.ink }} numberOfLines={1}>
                    {title}
                </Text>
                {caption ? (
                    <Text style={{ ...theme.v2.caption, color: theme.color.onSurfaceVariant }} numberOfLines={1}>
                        {caption}
                    </Text>
                ) : null}
            </View>

            {selecting ? (
                <View
                    pointerEvents="none"
                    style={{
                        position: "absolute", top: 10, right: 10,
                        width: 28, height: 28, borderRadius: 14,
                        backgroundColor: selected ? U.accentBright : U.photoChrome,
                        borderWidth: 1, borderColor: selected ? U.accentBright : U.photoChromeBorder,
                        alignItems: "center", justifyContent: "center",
                    }}
                >
                    {selected ? <Ionicons name="checkmark" size={18} color={U.buttonInk} /> : null}
                </View>
            ) : null}
        </Pressable>
    );
}
