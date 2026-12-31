import { computed, ref } from "vue";
import { defineStore } from "pinia";
import type { FileRecord } from "../types/api";
import { errorMessage } from "../lib/format";
import * as filesApi from "../api/files";

export const useFilesStore = defineStore("files", () => {
  const files = ref<FileRecord[]>([]);
  const loading = ref(false);
  const uploading = ref(false);
  const error = ref<string | null>(null);

  const totalBytes = computed(() => files.value.reduce((sum, file) => sum + file.size, 0));

  async function fetchFiles(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      const payload = await filesApi.listFiles();
      files.value = payload.files;
    } catch (cause) {
      error.value = errorMessage(cause, "加载文件失败");
      throw cause;
    } finally {
      loading.value = false;
    }
  }

  async function uploadFile(file: File): Promise<FileRecord> {
    uploading.value = true;
    error.value = null;
    try {
      const payload = await filesApi.uploadFile(file);
      files.value = [payload.file, ...files.value.filter((item) => item.id !== payload.file.id)];
      return payload.file;
    } catch (cause) {
      error.value = errorMessage(cause, "上传失败");
      throw cause;
    } finally {
      uploading.value = false;
    }
  }

  async function deleteFile(id: string): Promise<void> {
    error.value = null;
    try {
      await filesApi.deleteFile(id);
      files.value = files.value.filter((item) => item.id !== id);
    } catch (cause) {
      error.value = errorMessage(cause, "删除文件失败");
      throw cause;
    }
  }

  return { files, loading, uploading, error, totalBytes, fetchFiles, uploadFile, deleteFile };
});
