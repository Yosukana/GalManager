<script setup lang="ts">
import {
  NButton,
  NConfigProvider,
  NMessageProvider,
  NResult,
  NSpin,
  dateZhCN,
  darkTheme,
  zhCN,
} from "naive-ui";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink, RouterView } from "vue-router";
import { useAppStore } from "./stores/app";
import { useLibraryStore } from "./stores/library";
import { usePreferencesStore } from "./stores/preferences";

const store = useAppStore();
const library = useLibraryStore();
const preferences = usePreferencesStore();
const systemDark = ref(false);
let colorSchemeQuery: MediaQueryList | null = null;

const resolvedTheme = computed<"light" | "dark">(() => {
  if (preferences.theme === "system") {
    return systemDark.value ? "dark" : "light";
  }
  return preferences.theme;
});
const naiveTheme = computed(() => (resolvedTheme.value === "dark" ? darkTheme : null));

function updateSystemTheme(event: MediaQueryListEvent): void {
  systemDark.value = event.matches;
}

onMounted(() => {
  void store.initialize();
  colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  systemDark.value = colorSchemeQuery.matches;
  colorSchemeQuery.addEventListener("change", updateSystemTheme);
});

onBeforeUnmount(() => {
  colorSchemeQuery?.removeEventListener("change", updateSystemTheme);
});

watch(
  resolvedTheme,
  (value) => {
    document.documentElement.dataset.theme = value;
    document.documentElement.style.colorScheme = value;
  },
  { immediate: true },
);

watch(
  () => store.ready,
  (ready) => {
    if (!ready) return;
    void (async () => {
      await preferences.load();
      await library.initialize();
    })();
  },
  { immediate: true },
);
</script>

<template>
  <n-config-provider :locale="zhCN" :date-locale="dateZhCN" :theme="naiveTheme">
    <n-message-provider>
      <div class="app-shell">
        <header class="app-header">
          <div class="brand">
            <div class="brand-mark">G</div>
            <div>
        <h1>GalManager</h1>
              <p>轻量、便携的 Windows Galgame 管理器</p>
            </div>
          </div>
          <nav class="app-nav" aria-label="主导航">
            <RouterLink
              to="/"
              class="nav-link"
              exact-active-class="nav-link-active"
            >
              主页
            </RouterLink>
            <RouterLink to="/library" class="nav-link" active-class="nav-link-active">
              游戏库
            </RouterLink>
            <RouterLink to="/labels" class="nav-link" active-class="nav-link-active">
              标签与分组
            </RouterLink>
            <RouterLink to="/stats" class="nav-link" active-class="nav-link-active">
              统计
            </RouterLink>
            <RouterLink to="/settings" class="nav-link" active-class="nav-link-active">
              设置
            </RouterLink>
          </nav>
        </header>

        <main class="app-content">
          <div v-if="!store.ready" class="state-panel">
            <template v-if="store.error">
              <n-result status="error" title="启动失败" :description="store.error">
                <template #footer>
                  <n-button type="primary" @click="store.initialize">重试</n-button>
                </template>
              </n-result>
            </template>
            <div v-else class="loading">
              <n-spin size="large" />
              <span>正在初始化数据目录…</span>
            </div>
          </div>
          <RouterView v-else />
        </main>
      </div>
    </n-message-provider>
  </n-config-provider>
</template>
