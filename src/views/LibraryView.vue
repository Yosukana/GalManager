<script setup lang="ts">
import GamesCard from "../components/GamesCard.vue";
import LibraryCard from "../components/LibraryCard.vue";
</script>

<template>
  <div class="page">
    <header class="page-heading">
      <h2>游戏库</h2>
    </header>
    <LibraryCard />
    <GamesCard />
  </div>
</template>
