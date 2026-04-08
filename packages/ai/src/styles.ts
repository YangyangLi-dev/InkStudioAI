/**
 * styles.ts — Tattoo style definitions matching the contracts TattooStyleEnum.
 */

export const TATTOO_STYLES = [
  "traditional",
  "neo-traditional",
  "realism",
  "watercolor",
  "blackwork",
  "geometric",
  "japanese",
  "tribal",
  "new-school",
  "fine-line",
] as const;

export type TattooStyleId = (typeof TATTOO_STYLES)[number];

export interface TattooStyleMeta {
  id: TattooStyleId;
  label: string;
  promptModifier: string;
}

export const TATTOO_STYLE_META: TattooStyleMeta[] = [
  {
    id: "traditional",
    label: "Traditional",
    promptModifier: "bold outlines, limited color palette, classic American traditional tattoo style",
  },
  {
    id: "neo-traditional",
    label: "Neo-Traditional",
    promptModifier: "bold lines, rich colors, neo-traditional tattoo style with Art Nouveau influences",
  },
  {
    id: "realism",
    label: "Realism",
    promptModifier: "photorealistic, highly detailed, realism tattoo style with shading and depth",
  },
  {
    id: "watercolor",
    label: "Watercolor",
    promptModifier: "watercolor painting style, soft edges, flowing colors, no harsh outlines",
  },
  {
    id: "blackwork",
    label: "Blackwork",
    promptModifier: "black ink only, bold geometric or illustrative blackwork tattoo style",
  },
  {
    id: "geometric",
    label: "Geometric",
    promptModifier: "precise geometric shapes, sacred geometry, dotwork, geometric tattoo style",
  },
  {
    id: "japanese",
    label: "Japanese",
    promptModifier: "Irezumi style, traditional Japanese tattoo, bold outlines, waves, koi, cherry blossom",
  },
  {
    id: "tribal",
    label: "Tribal",
    promptModifier: "tribal tattoo style, bold black patterns, symmetrical, Polynesian or Maori influences",
  },
  {
    id: "new-school",
    label: "New School",
    promptModifier: "exaggerated proportions, vivid colors, cartoon-like, new school tattoo style",
  },
  {
    id: "fine-line",
    label: "Fine Line",
    promptModifier: "delicate fine line tattoo, thin precise lines, minimalist, single needle style",
  },
];
