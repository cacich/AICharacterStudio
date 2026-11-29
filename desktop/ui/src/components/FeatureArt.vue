<script setup lang="ts">
defineProps<{ name: string }>()
</script>

<!-- 各入口的線稿圖示。.a 為主色調線條，.d 為虛線輔助線。 -->
<template>
  <svg class="art" viewBox="0 0 240 240" fill="none" aria-hidden="true">
    <template v-if="name === 'characters'">
      <circle class="d" cx="120" cy="120" r="104" />
      <circle cx="120" cy="96" r="34" />
      <path d="M54 204c4-40 30-62 66-62s62 22 66 62" />
      <path class="a" d="M24 40V24h16M200 24h16v16M216 200v16h-16M40 216H24v-16" />
      <path class="a" d="M120 6v14M120 220v14M6 120h14M220 120h14" />
    </template>

    <template v-else-if="name === 'generate'">
      <rect class="d" x="30" y="46" width="180" height="148" />
      <path class="a" d="M120 40c5 52 28 75 80 80-52 5-75 28-80 80-5-52-28-75-80-80 52-5 75-28 80-80z" />
      <path d="M196 26c2 14 8 20 22 22-14 2-20 8-22 22-2-14-8-20-22-22 14-2 20-8 22-22z" />
      <circle cx="46" cy="208" r="8" />
    </template>

    <template v-else-if="name === 'workflows'">
      <rect x="16" y="34" width="62" height="46" />
      <rect x="16" y="160" width="62" height="46" />
      <rect class="a" x="100" y="97" width="62" height="46" />
      <rect x="184" y="97" width="40" height="46" />
      <path d="M78 57h11v52h11M78 183h11v-52h11" />
      <path class="a" d="M162 120h22" />
      <path class="d" d="M26 48h30M26 62h18M26 174h30M26 188h18M110 111h30M110 125h18" />
      <circle cx="78" cy="57" r="4" />
      <circle cx="78" cy="183" r="4" />
      <circle class="a" cx="100" cy="109" r="4" />
      <circle class="a" cx="100" cy="131" r="4" />
      <circle class="a" cx="162" cy="120" r="4" />
      <circle cx="184" cy="120" r="4" />
    </template>

    <template v-else-if="name === 'assets'">
      <rect x="24" y="24" width="56" height="56" />
      <rect x="92" y="24" width="56" height="56" />
      <rect class="d" x="160" y="24" width="56" height="56" />
      <rect x="24" y="92" width="56" height="56" />
      <rect class="a" x="92" y="92" width="56" height="56" />
      <rect x="160" y="92" width="56" height="56" />
      <rect class="d" x="24" y="160" width="56" height="56" />
      <rect x="92" y="160" width="56" height="56" />
      <rect x="160" y="160" width="56" height="56" />
      <path class="a" d="M106 121l10 10 18-22" />
      <path class="d" d="M160 24l56 56M24 216l56-56" />
    </template>

    <template v-else-if="name === 'lora'">
      <path d="M120 124l88 44-88 44-88-44z" />
      <path d="M120 80l88 44-88 44-88-44z" />
      <path class="a" d="M120 36l88 44-88 44-88-44z" />
      <path class="d" d="M32 80v88M208 80v88M120 124v88" />
      <circle class="a" cx="120" cy="80" r="5" />
    </template>

    <template v-else-if="name === 'references'">
      <rect class="d" x="52" y="44" width="124" height="150" transform="rotate(-10 114 119)" />
      <rect x="64" y="44" width="124" height="150" transform="rotate(7 126 119)" />
      <rect x="58" y="50" width="124" height="150" />
      <path d="M68 176l32-34 22 22 18-16 32 32" />
      <circle class="a" cx="92" cy="92" r="12" />
      <path class="a" d="M142 50v42l12-10 12 10V50" />
    </template>

    <template v-else>
      <path class="a" d="M16 112h44l16-46 22 96 22-124 20 92 12-18h72" />
      <path class="d" d="M16 176h208M16 204h208" />
      <path d="M16 176h136M16 204h72" />
      <circle class="a" cx="152" cy="176" r="5" />
      <circle cx="88" cy="204" r="5" />
    </template>
  </svg>
</template>

<style>
.art {
  display: block;
  overflow: visible;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: square;
  stroke-linejoin: miter;
}

.art * {
  vector-effect: non-scaling-stroke;
}

.art .d {
  stroke-dasharray: 3 6;
  opacity: 0.7;
}

.art .a {
  stroke: var(--art-accent, currentColor);
  transition: stroke 0.3s;
}
</style>
