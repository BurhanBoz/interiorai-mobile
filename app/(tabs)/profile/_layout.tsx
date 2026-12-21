import { Stack } from "expo-router";
import { theme } from "@/config/theme";

export default function ProfileLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.color.surface },
      }}
    />
  );
}
