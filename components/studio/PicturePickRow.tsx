import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";

import { theme } from "@/config/theme";
import { useStudioStore } from "@/stores/studioStore";
import { pickFor, usePicturePickStore } from "@/stores/picturePickStore";

const U = theme.umber;
const V = theme.v2;
const R = theme.v2Layout.radius;

/** The app's words for the models it knows; a code it does not know shows the server's name. */
const MODEL_LABEL: Record<string, string> = { "": "studio.model_classic", nb3: "studio.model_new" };

/**
 * Which model draws the design and how large it is (4.5.0) — two switches in one line above the
 * price they change. Each is drawn only while the server offers a choice (picturePickStore); with
 * neither, or for Magic Edit, there is no row and the footer is what it was.
 *
 * <p>No headings and no explanation: "+1" and "+2" are the credits an option adds, and the total
 * sits right under it.
 */
export function PicturePickRow() {
    const { t } = useTranslation();
    const mode = useStudioStore((s) => s.mode);
    const numOutputs = useStudioStore((s) => s.numOutputs);
    const store = usePicturePickStore();
    const pick = pickFor(store, mode, numOutputs);
    if (!pick.model && !pick.size) return null;

    return (
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 10 }}>
            {pick.model ? (
                <Segments
                    grow={1.7}
                    selected={pick.model.code}
                    options={store.models.map((m) => ({
                        code: m.code,
                        label: MODEL_LABEL[m.code] ? t(MODEL_LABEL[m.code]) : m.name,
                        extra: m.extraCredits,
                    }))}
                    onPick={store.pickModel}
                />
            ) : null}
            {pick.size ? (
                <Segments
                    grow={1}
                    selected={pick.size.code}
                    options={store.sizes.map((s) => ({ code: s.code, label: s.code, extra: s.extraCredits }))}
                    onPick={store.pickSize}
                />
            ) : null}
        </View>
    );
}

function Segments({ grow, selected, options, onPick }: {
    grow: number;
    selected: string;
    options: { code: string; label: string; extra: number }[];
    onPick: (code: string) => void;
}) {
    const { t } = useTranslation();
    return (
        <View
            accessibilityRole="radiogroup"
            style={{
                flexGrow: grow,
                flexBasis: 0,
                flexDirection: "row",
                padding: 2,
                borderRadius: R.pill,
                backgroundColor: U.surface,
                borderWidth: 1,
                borderColor: U.lineNeutral,
            }}
        >
            {options.map((o) => {
                const on = o.code === selected;
                return (
                    <Pressable
                        key={o.code}
                        onPress={() => {
                            if (on) return;
                            Haptics.selectionAsync();
                            onPick(o.code);
                        }}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on, selected: on }}
                        accessibilityLabel={o.extra > 0 ? `${o.label}, +${t("studio.credit_cost", { count: o.extra })}` : o.label}
                        // 30pt tall like a system segmented control; the finger gets 44.
                        hitSlop={{ top: 7, bottom: 7 }}
                        style={{
                            flexGrow: 1,
                            flexShrink: 1,
                            height: 30,
                            paddingHorizontal: 6,
                            borderRadius: R.pill,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: on ? U.sheetSurface : "transparent",
                            borderWidth: 1,
                            borderColor: on ? U.accent : "transparent",
                        }}
                    >
                        <Text style={{ ...V.row, fontSize: 13.5, color: on ? U.accentBright : U.inkMuted }} numberOfLines={1}>
                            {o.label}
                            {o.extra > 0 ? (
                                <Text style={{ fontFamily: "Inter-Medium", fontSize: 11.5, color: U.inkMuted }}>{`  +${o.extra}`}</Text>
                            ) : null}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}
