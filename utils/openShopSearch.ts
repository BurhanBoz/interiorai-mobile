import { Linking } from "react-native";
import { track } from "@/services/analytics";
import type { ShopItem } from "@/types/api";

/**
 * "Find similar": the item's search, in the browser (4.0.0).
 *
 * <p>The URL is built by the server, but it is still a string from the
 * network handed to the OS — so only a web address is opened, never another
 * scheme. `surface` says which list the tap came from.
 */
export function openShopSearch(item: ShopItem, surface: "result" | "room") {
    if (!/^https?:\/\//i.test(item.searchUrl ?? "")) return;
    track("shop_item_opened", { category: item.category ?? null, surface });
    Linking.openURL(item.searchUrl).catch(() => {});
}
