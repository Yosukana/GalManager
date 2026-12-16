import { defineStore } from "pinia";
import { ref, shallowRef } from "vue";
import { errorMessage } from "../errors";
import { createAppServices, type AppServices } from "../services/runtime";

export const useAppStore = defineStore("app", () => {
  const ready = ref(false);
  const initializing = ref(false);
  const error = ref<string | null>(null);
  const services = shallowRef<AppServices | null>(null);
  const labelsVersion = ref(0);

  async function initialize(): Promise<void> {
    if (ready.value || initializing.value) return;
    initializing.value = true;
    error.value = null;
    try {
      services.value = await createAppServices();
      ready.value = true;
    } catch (cause) {
      error.value = errorMessage(cause);
    } finally {
      initializing.value = false;
    }
  }

  function notifyLabelsChanged(): void {
    labelsVersion.value += 1;
  }

  return {
    ready,
    initializing,
    error,
    services,
    labelsVersion,
    initialize,
    notifyLabelsChanged,
  };
});
