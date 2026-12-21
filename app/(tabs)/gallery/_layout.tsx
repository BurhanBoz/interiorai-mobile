import { Stack } from "expo-router";
import { theme } from "@/config/theme";

export default function GalleryLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.color.surface },
      }}
    />
  );
}
