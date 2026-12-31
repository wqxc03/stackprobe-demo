<script setup lang="ts">
const ICONS = {
  arrowRight: ["M5 12h14", "m13 6 6 6-6 6"],
  arrowUpRight: ["M7 17 17 7", "M8 7h9v9"],
  check: ["m5 12 4 4 10-10"],
  checkCircle: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", "m8.5 12 2.5 2.5 4.5-5"],
  shield: ["M12 3 5 6v5c0 4.5 2.8 7.8 7 10 4.2-2.2 7-5.5 7-10V6l-7-3Z", "m9 12 2 2 4-4"],
  database: [
    "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z",
    "M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6",
    "M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  ],
  layers: ["m12 3 9 5-9 5-9-5 9-5Z", "m3 12 9 5 9-5", "m3 16 9 5 9-5"],
  upload: ["M12 16V4", "m7 9 5-5 5 5", "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"],
  download: ["M12 4v12", "m7 11 5 5 5-5", "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"],
  trash: ["M4 7h16", "M9 7V4h6v3", "m6 7 1 13h10l1-13", "M10 11v5", "M14 11v5"],
  note: ["M7 3h7l5 5v13H5V3h2Z", "M14 3v5h5", "M8 13h8", "M8 17h5"],
  fileText: ["M6 3h8l5 5v13H6V3Z", "M14 3v5h5", "M9 13h7", "M9 17h7"],
  lock: ["M6 10h12v11H6V10Z", "M8 10V7a4 4 0 0 1 8 0v3", "M12 14v3"],
  alert: ["M12 3 2.8 19h18.4L12 3Z", "M12 9v4", "M12 16.5h.01"],
  info: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", "M12 11v6", "M12 7.5h.01"],
  logout: ["M10 4H5v16h5", "M14 8l4 4-4 4", "M18 12H9"],
  menu: ["M4 7h16", "M4 12h16", "M4 17h16"],
  close: ["M6 6l12 12", "M18 6 6 18"],
  monitor: ["M3 5h18v12H3V5Z", "M8 21h8", "M12 17v4"],
  server: [
    "M4 5h16v5H4V5Z",
    "M4 14h16v5H4v-5Z",
    "M7 7.5h.01",
    "M7 16.5h.01",
    "M10 7.5h4",
    "M10 16.5h4",
  ],
  refresh: ["M20 12a8 8 0 1 1-2.3-5.6", "M20 4v5h-5"],
  eye: [
    "M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z",
    "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  ],
  plus: ["M12 5v14", "M5 12h14"],
  users: [
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    "M22 21v-2a4 4 0 0 0-3-3.9",
    "M16 3.1a4 4 0 0 1 0 7.8",
  ],
  hardDrive: ["M4 6h16v12H4V6Z", "M7 15h.01", "M10 15h.01", "M15 9h3"],
  activity: ["M3 12h4l2.5-7 5 14 2.5-7h4"],
  key: ["M14 7a4 4 0 1 1 3.5 4L20 13.5V17h-3.5v-2.5H14L10.5 18H7v-3.5L13 10", "M16.5 7.5h.01"],
  external: ["M14 4h6v6", "M20 4 10 14", "M18 14v5H5V6h5"],
  clock: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", "M12 7v5l3 2"],
  user: ["M20 21a8 8 0 0 0-16 0", "M12 13a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z"],
  sparkles: ["m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z", "M19 16v4", "M17 18h4"],
} as const;

export type IconName = keyof typeof ICONS;

withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 20 });
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="(path, index) in ICONS[name]" :key="index" :d="path" />
  </svg>
</template>
