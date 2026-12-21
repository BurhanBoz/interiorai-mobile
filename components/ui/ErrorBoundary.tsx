import React, { Component, type ReactNode } from "react";
import { theme } from "@/config/theme";
import { View, Text, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";

interface Props {
    children: ReactNode;
}

interface State {
    error: Error | null;
    errorInfo: string | null;
}

/**
 * Last-ditch catch-all for render-time crashes. Wraps the whole app so a
 * broken screen can't wedge the user on a blank view — they see a branded
 * error screen with a "Return home" escape hatch and the option to expand
 * the stack trace in dev.
 *
 * Sentry hook point: when a DSN is configured, forward the captured error
 * in {@link componentDidCatch}. We deliberately don't hard-depend on Sentry
 * yet (no DSN in this codebase) — adding a conditional is a one-line diff
 * when the user provisions one.
 */
export class ErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = { error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error: Error): Partial<State> {
        return { error };
    }

    componentDidCatch(error: Error, info: React.ErrorInfo) {
        const stack = info.componentStack ?? "";
        this.setState({ errorInfo: stack });
        // eslint-disable-next-line no-console
        console.error("[ErrorBoundary]", error, stack);
        // Hook for Sentry / Bugsnag / any crash reporter:
        //   Sentry.captureException(error, { contexts: { react: { componentStack: stack } } });
    }

    handleRestart = () => {
        this.setState({ error: null, errorInfo: null });
        router.replace("/(tabs)/gallery");
    };

    render() {
        if (!this.state.error) return this.props.children;

        return (
            <SafeAreaView style={{ flex: 1, backgroundColor: theme.color.surface }}>
                <ScrollView
                    contentContainerStyle={{
                        flexGrow: 1,
                        justifyContent: "center",
                        paddingHorizontal: 32,
                        paddingVertical: 48,
                    }}
                >
                    <View style={{ alignItems: "center", marginBottom: 24 }}>
                        <View
                            style={{
                                width: 72,
                                height: 72,
                                borderRadius: 36,
                                backgroundColor: "rgba(179,64,46,0.10)",
                                borderWidth: 1,
                                borderColor: "rgba(179,64,46,0.35)",
                                alignItems: "center",
                                justifyContent: "center",
                                marginBottom: 24,
                            }}
                        >
                            <Ionicons name="alert-circle-outline" size={36} color={theme.color.danger} />
                        </View>
                        <Text
                            style={{
                                ...theme.text.headline,
                                color: theme.color.onSurface,
                                textAlign: "center",
                                marginBottom: 8,
                              }}
                        >
                            Something Went Wrong
                        </Text>
                        <Text
                            style={{
                                ...theme.text.body,
                                color: theme.color.onSurfaceMuted,
                                textAlign: "center",
                                maxWidth: 320,
                              }}
                        >
                            The app hit an unexpected error. You can return home and try
                            again — nothing was lost.
                        </Text>
                    </View>

                    {__DEV__ && this.state.error ? (
                        <View
                            style={{
                                backgroundColor: theme.color.surfaceContainer,
                                borderRadius: theme.radius.sm,
                                padding: 16,
                                marginBottom: 24,
                                borderWidth: 1,
                                borderColor: "rgba(20,32,26,0.18)",
                            }}
                        >
                            <Text
                                style={{
                                    ...theme.text.caption,
                                    color: theme.color.goldMidday,
                                    marginBottom: 8,
                                  }}
                            >
                                Dev Debug
                            </Text>
                            <Text
                                style={{
                                    fontSize: 12,
                                    color: theme.color.onSurface,
                                    fontFamily: "Courier",
                                    marginBottom: 8,
                                }}
                            >
                                {this.state.error.message}
                            </Text>
                            {this.state.errorInfo ? (
                                <Text
                                    style={{
                                        fontSize: 10,
                                        color: theme.color.onSurfaceMuted,
                                        fontFamily: "Courier",
                                        lineHeight: 14,
                                    }}
                                    numberOfLines={12}
                                >
                                    {this.state.errorInfo}
                                </Text>
                            ) : null}
                        </View>
                    ) : null}

                    <Pressable onPress={this.handleRestart}>
                        <LinearGradient
                            colors={[theme.color.goldMidday, theme.color.goldDusk]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={{
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "center",
                                height: 54,
                                borderRadius: theme.radius.md,
                                gap: 10,
                            }}
                        >
                            <Text
                                style={{
                                    ...theme.text.caption,
                                    color: theme.color.onGold,
                                  }}
                            >
                                Return Home
                            </Text>
                            <Ionicons name="arrow-forward" size={18} color={theme.color.onGold} />
                        </LinearGradient>
                    </Pressable>
                </ScrollView>
            </SafeAreaView>
        );
    }
}
