import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { theme } from "@/config/theme";

const U = theme.umber;
/** The server's limit on a room's name. */
const NAME_MAX = 60;

/**
 * The room's name, as the screen's title — and the place it is changed.
 *
 * <p>A tap on the title (or its pencil) turns it into a field in the same
 * face and size, so renaming is editing the heading, not filling in a form.
 * Done on the keyboard, or leaving the field, saves; an unchanged name saves
 * nothing. Clearing it gives the room back its type's name ("Living room"),
 * which is also what the empty field shows as its placeholder.
 */
export function RoomTitle({
    name, fallback, onRename,
}: {
    /** The user's own name for the room; null when they have not given one. */
    name: string | null;
    /** What the room is called without one: its type, or "My room". */
    fallback: string;
    /** Resolves when the name is saved; throws when it is not. */
    onRename: (name: string | null) => Promise<void>;
}) {
    const { t } = useTranslation();
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState("");
    const [saving, setSaving] = useState(false);
    // Done fires submit AND blur; the first one in commits.
    const committed = useRef(false);

    const open = () => {
        if (saving) return;
        committed.current = false;
        setDraft(name ?? "");
        setEditing(true);
    };

    const commit = async () => {
        if (committed.current) return;
        committed.current = true;
        setEditing(false);
        const next = draft.trim();
        if (next === (name ?? "")) return;
        setSaving(true);
        try {
            await onRename(next || null);
        } catch {
            /* the screen says so; the title simply stays what it was */
        } finally {
            setSaving(false);
        }
    };

    const shown = name || fallback;
    const face = { ...theme.v2.displayS, color: U.ink } as const;

    if (editing) {
        return (
            <TextInput
                value={draft}
                onChangeText={setDraft}
                autoFocus
                maxLength={NAME_MAX}
                placeholder={fallback}
                placeholderTextColor={U.inkMuted}
                selectionColor={U.accent}
                returnKeyType="done"
                onSubmitEditing={commit}
                onBlur={commit}
                accessibilityLabel={t("my_room.rename")}
                style={{
                    ...face, paddingVertical: 4, paddingHorizontal: 0,
                    borderBottomWidth: 1, borderBottomColor: U.accent,
                }}
            />
        );
    }

    return (
        <Pressable
            onPress={open}
            accessibilityRole="button"
            accessibilityLabel={`${shown}. ${t("my_room.rename")}`}
            accessibilityState={{ busy: saving }}
            style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
        >
            <Text accessibilityRole="header" style={{ ...face, flexShrink: 1 }} numberOfLines={2}>
                {shown}
            </Text>
            <View style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}>
                {saving ? (
                    <ActivityIndicator size="small" color={U.accentBright} />
                ) : (
                    <Ionicons name="pencil" size={16} color={U.accentBright} />
                )}
            </View>
        </Pressable>
    );
}
