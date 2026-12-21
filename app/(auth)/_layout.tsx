import { theme } from "@/config/theme";
import { Stack } from "expo-router";

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.color.surface },
        animation: "fade",
      }}
    />
  );
}
