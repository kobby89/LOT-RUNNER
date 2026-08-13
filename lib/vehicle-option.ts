import type { Prisma } from "@prisma/client";

export type VehicleOption = {
  id: string;
  label: string;
  lotNumber?: string;
  price?: number;
  description?: string;
  imageUrl?: string;
};

export function vehicleOptionsFromJson(value: Prisma.JsonValue | null): VehicleOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    if (typeof item.id !== "string" || typeof item.label !== "string") return [];
    return [{
      id: item.id,
      label: item.label,
      lotNumber: typeof item.lotNumber === "string" ? item.lotNumber : undefined,
      price: typeof item.price === "number" ? item.price : undefined,
      description: typeof item.description === "string" ? item.description : undefined,
      imageUrl: typeof item.imageUrl === "string" ? item.imageUrl : undefined,
    }];
  });
}
