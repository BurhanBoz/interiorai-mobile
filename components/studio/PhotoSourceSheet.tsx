import { Pressable, Text, View, type ImageSourcePropType } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { theme } from "@/config/theme";
import { BottomSheet } from "./BottomSheet";

const U = theme.umber;
const V = theme.v2;
const R = theme.v2Layout.radius;

type Picture = ImageSourcePropType | { uri: string };

/**
 * Where the photo comes from — camera or library — for the tool whose tile was
 * just tapped (4.1.0, owner 8 Dec 2026).
 *
 * <p><b>Why it is back.</b> 3.0.0 put the camera and the library on top of the
 * home screen as two doors and made the tiles under them a selection. In the 30
 * days to 8 December that cost the tools their users: 27 people chose "Furnish
 * an empty room" and 11 added a photo; whoever tapped a door without choosing
 * got the season by default (95 of 110). A tile is now the door itself: it
 * opens this sheet, the sheet says which tool the photo is for, and the photo
 * goes to that tool.
 *
 * <p>The sheet shows the tool's own before and after, small, so the question
 * "a photo of what?" is answered by a picture and not by a sentence. Text is
 * the tool's name, one line asking for the room, and the two sources.
 *
 * <p>The library is the gold button: it is used twice as often as the camera
 * (192 taps against 95), and the button that most people want should not be the
 * quiet one. The consent gate lives in {@code useImagePicker}, which both paths
 * go through, so nothing here can send a photo unasked.
 */
export function PhotoSourceSheet({
    title,
    before,
    after,
    onPick,
    onClose,
}: {
    /** The tool the photo is for, in the user's language. */
    title: string;
    before?: Picture;
    after?: Picture;
    onPick: (source: "camera" | "gallery") => void;
    onClose: () => void;
}) {
    const { t } = useTranslation();

    return (
        <BottomSheet onClose={onClose}>
            <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 34 }}>
                <View style={{ alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: U.lineNeutral, marginBottom: 18 }} />

                {before && after ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 112, marginBottom: 18 }}>
                        <Thumb source={before} />
                        <Ionicons name="arrow-forward" size={16} color={U.accentBright} />
                        <Thumb source={after} lit />
                    </View>
                ) : null}

                <Text style={{ ...V.displayS, color: U.ink }} numberOfLines={2} accessibilityRole="header">
                    {title}
                </Text>
                <Text style={{ ...V.rowQuiet, color: U.inkMuted, marginTop: 6, marginBottom: 20 }}>
                    {t("studio.photo_source_title")}
                </Text>

                <SourceButton
                    label={t("studio.choose_from_library")}
                    icon="images-outline"
                    primary
                    onPress={() => onPick("gallery")}
                />
                <View style={{ height: 10 }} />
                <SourceButton
                    label={t("studio.take_photo")}
                    icon="camera-outline"
                    onPress={() => onPick("camera")}
                />
            </View>
        </BottomSheet>
    );
}

function Thumb({ source, lit }: { source: Picture; lit?: boolean }) {
    return (
        <View
            style={{
                flex: 1, height: "100%", borderRadius: R.tile, overflow: "hidden", backgroundColor: U.surface,
                borderWidth: lit ? 1.5 : 1, borderColor: lit ? U.accentBright : U.lineNeutral,
            }}
        >
            <ExpoImage source={source as never} style={{ width: "100%", height: "100%" }} contentFit="cover" />
        </View>
    );
}

function SourceButton({
    label, icon, primary, onPress,
}: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    primary?: boolean;
    onPress: () => void;
}) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={{
                height: 56,
                borderRadius: R.button,
                backgroundColor: primary ? U.buttonFill : "transparent",
                borderWidth: primary ? 0 : 1,
                borderColor: U.accent,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
            }}
        >
            <Ionicons name={icon} size={20} color={primary ? U.buttonInk : U.accentBright} />
            <Text style={{ ...V.button, color: primary ? U.buttonInk : U.accentBright }} numberOfLines={1}>
                {label}
            </Text>
        </Pressable>
    );
}
