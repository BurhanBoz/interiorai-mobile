import { View, Text, Pressable } from "react-native";
import { theme } from "@/config/theme";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

const BG_IMAGE =
  "https://lh3.googleusercontent.com/aida-public/AB6AXuCurDPq42uAD3GG3ExXQL-CFs2cYA7Jpa47kTFBLVrNH9vAvyt-4Ser6B2RC0qCfUD2LJUpwaWh_Rn-Bsxh8oOsZcAWxgSozfnBvAlMKrJ2ND6FTbYbZJsErZwd4_RExgReqq0_8Ab-KZpCtEYZZU_-K7rRozifzNgulZcosn1m4dqoheHLbS25saXKuV9l42fD8w23hRqKn8hLYjSyX0CFHzICn8fKHB_DKVxT-nPnVuuJOerL1baw7w4FAy3ODIfzZTggiQqmaro";

export default function NotFoundScreen() {
  return (
    <View className="flex-1 bg-surface">
      {/* Cinematic architecture background – grayscale via reduced opacity */}
      <Image
        source={{ uri: BG_IMAGE }}
        style={{
          position: "absolute",
          width: "100%",
          height: "100%",
          opacity: 0.4,
        }}
        contentFit="cover"
      />

      {/* Top gradient: dark → transparent */}
      <LinearGradient
        colors={["rgba(250,251,249,0.8)", "rgba(250,251,249,0)"]}
        locations={[0, 0.4]}
        style={{ position: "absolute", width: "100%", height: "100%" }}
      />

      {/* Bottom gradient: transparent → dark */}
      <LinearGradient
        colors={["rgba(250,251,249,0)", "rgba(250,251,249,1)"]}
        locations={[0.6, 1]}
        style={{ position: "absolute", width: "100%", height: "100%" }}
      />

      <SafeAreaView className="flex-1">
        <View className="flex-1 justify-center px-6">
          {/* Error Label */}
          <Text
            className="font-label font-medium mb-6"
            style={{
              ...theme.text.caption,
              color: theme.color.goldMidday,
            }}
          >
            ERROR 404
          </Text>

          {/* Headline */}
          <Text
            className="font-headline text-on-surface mb-8"
            style={{ ...theme.text.hero }}
          >
            Page Not{"\n"}Found
          </Text>

          {/* Description */}
          <Text
            className="font-body text-on-surface-variant leading-relaxed mb-12"
            style={{ ...theme.text.subtitle, maxWidth: 320 }}
          >
            The space you are looking for has been moved or archived. Our
            digital curators are currently renovating this section.
          </Text>

          {/* CTA Button */}
          <Pressable
            onPress={() => router.replace("/(tabs)/studio")}
            style={({ pressed }) => ({
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            <LinearGradient
              colors={[theme.color.goldMidday, theme.color.goldDusk]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                height: 56,
                borderRadius: theme.radius.md,
                paddingHorizontal: theme.space.gutter,
                borderWidth: 1,
                borderColor: "rgba(30,92,71,0.3)",
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  ...theme.text.caption,
                  color: theme.color.onGold,
                }}
              >
                Return to Studio
              </Text>
              <Ionicons name="arrow-forward" size={20} color={theme.color.onGold} />
            </LinearGradient>
          </Pressable>
        </View>

        {/* Decorative "VOID" watermark */}
        <View
          className="absolute"
          style={{ bottom: -24, left: -12, opacity: 0.05 }}
          pointerEvents="none"
        >
          <Text
            className="font-label"
            style={{
              ...theme.text.caption,
              color: theme.color.onSurface,
            }}
          >
            VOID
          </Text>
        </View>
      </SafeAreaView>
    </View>
  );
}
