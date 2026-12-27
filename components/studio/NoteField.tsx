import { TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { theme } from "@/config/theme";
import { useStudioStore } from "@/stores/studioStore";

const U = theme.umber;
const V = theme.v2;
const R = theme.v2Layout.radius;

/** The server reads this much of a client's own words (the website's field stops there too). */
const MAX_NOTE = 300;

/**
 * What the client wants, in their own words (4.5.0; the website's "Anything specific?"). One field
 * in two places: the Advanced sheet, and — when a finished design is the photo — right under that
 * photo, where it asks what should change. Same look as Magic Edit's field; the placeholder is all
 * the text there is.
 */
export function NoteField({ label, lines = 1 }: { label: string; lines?: number }) {
    const note = useStudioStore((s) => s.note);
    const setNote = useStudioStore((s) => s.setNote);
    const multiline = lines > 1;
    return (
        <View
            style={{
                flexDirection: "row",
                alignItems: multiline ? "flex-start" : "center",
                gap: 10,
                minHeight: multiline ? 72 : 48,
                paddingHorizontal: 14,
                paddingVertical: multiline ? 12 : 0,
                borderRadius: R.inline,
                backgroundColor: U.surface,
                borderWidth: 1,
                borderColor: note ? U.accent : U.lineNeutral,
            }}
        >
            <Ionicons name="create-outline" size={17} color={U.accent} style={{ marginTop: multiline ? 2 : 0 }} />
            <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={label}
                placeholderTextColor={U.inkMuted}
                accessibilityLabel={label}
                autoCapitalize="sentences"
                returnKeyType="done"
                multiline={multiline}
                // Return closes the keyboard in both shapes: the sheet's button sits under it.
                submitBehavior="blurAndSubmit"
                maxLength={MAX_NOTE}
                style={{
                    ...V.rowQuiet,
                    fontSize: 14.5,
                    lineHeight: multiline ? 20 : undefined,
                    color: U.ink,
                    flex: 1,
                    paddingVertical: 0,
                    paddingTop: 0,
                    minHeight: multiline ? 44 : undefined,
                }}
            />
        </View>
    );
}
