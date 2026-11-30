import api from "./api";
import type { ShopItem } from "@/types/api";

/**
 * "Shop this look" (4.0.0): the furniture list the design was prompted with,
 * each piece as a search for something like it. An empty array is a normal
 * answer — designs made before 4.0.0 have no list.
 */
export async function getJobShopItems(jobId: string): Promise<ShopItem[]> {
    const { data } = await api.get<ShopItem[]>(`/api/jobs/${jobId}/shop-items`);
    return data;
}
