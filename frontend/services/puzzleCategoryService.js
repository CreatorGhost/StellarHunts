import { apiClient } from "@/lib/api";

/** Loads the puzzle categories (name, slug, icon) from the backend. */
export async function fetchPuzzleCategories() {
  const response = await apiClient.get("/puzzle-categories/categories");
  const data = response.data;
  if (Array.isArray(data)) return data;
  return data?.data ?? [];
}
