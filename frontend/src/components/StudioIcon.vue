<script setup lang="ts">
defineProps<{ name: string; size?: number }>();
const paths: Record<string, string> = {
  artworks: "M2 5h15v13H2z M5 14l3-4 3 3 2-2 4 4 M6 8h.01 M20 8v13H5",
  trash: "M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7m4-7v7",
  outfit: "M8 3 3 6 1.5 10l4 2 1.5-2v11h10V10l1.5 2 4-2L21 6l-5-3a4 4 0 0 1-8 0z",
  pose: "M15 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M4 7l6 2 4-1 6-4 M12 9l-2 6-5 5m5-5 5 1 3 5",
  projects: "M3 7h7l2 2h9v10H3z M3 7V5h7l2 2h7",
  generate: "m13 2-9 12h7l-1 8 10-13h-8z",
  gallery: "M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M15 9h.01",
  datasets: "m3 7 9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4",
  training:
    "M7 7h10v10H7z M10 10h4v4h-4z M9 3v4m6-4v4M9 17v4m6-4v4M3 9h4m-4 6h4m10-6h4m-4 6h4",
  compare: "M3 5h18v14H3z M12 3v18 M7 10v4m10-5v6",
  library: "M3 4h4v16H3z M9 4h4v16H9z M15 6l4-1 3 14-4 1z",
  jobs: "M3 12h4l3-8 4 15 3-7h4",
  terminal: "m4 7 4 5-4 5m7 0h8",
  plus: "M12 5v14M5 12h14",
  external: "M14 4h6v6m0-6-10 10m0-9H4v15h15v-6",
  menu: "M3 5h18v14H3z M9 5v14",
  save: "M4 3h13l3 3v15H4z M8 3v6h8V3 M8 21v-7h8v7",
  edit: "m4 16-1 5 5-1L20 8l-4-4z M14 6l4 4",
  chevron: "m9 5 7 7-7 7",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5M4 15v5h5",
  settings: "M3 7h7m4 0h7M3 17h11m4 0h3 M10 4v6m4 4v6",
  download: "M12 3v12m-4-4 4 4 4-4 M4 16v4h16v-4",
  file: "M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8m-8 4h6",
  prompt: "M4 5h16v12h-9l-6 4v-4H4z M8 9h8m-8 4h5",
  close: "m5 5 14 14M19 5 5 19",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M12 6v6l4 2",
  stack: "M4 4h12v12H4z M8 20h12V8",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0z M15 15l6 6",
  tag: "M3 4h8l10 10-7 7L3 10z M7 7h.01",
  check: "m4 12 5 5L20 6",
};
</script>
<template>
  <svg
    :width="size || 18"
    :height="size || 18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.65"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name]" />
  </svg>
</template>
