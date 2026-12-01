import profiles from "../../../../configs/generation-models.json";

export const generationModels = profiles;
export type ModelKey = keyof typeof generationModels;
export function generationModelLabel(key: ModelKey = "anima") {
  return generationModels[key]?.label ?? key;
}
