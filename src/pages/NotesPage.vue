<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import type { Note } from "../types/api";
import { ApiError } from "../api/http";
import { useNotesStore } from "../stores/notes";
import { useToastStore } from "../stores/toast";
import { errorMessage, formatDateTime, relativeTime } from "../lib/format";
import Icon from "../components/Icon.vue";
import StatusPill from "../components/StatusPill.vue";

const notesStore = useNotesStore();
const toast = useToastStore();
const router = useRouter();

const selectedId = ref<string | null>(null);
const isNew = ref(false);
const draft = reactive({ title: "", content: "" });
const confirmDelete = ref(false);
const formError = ref("");
const loadFailed = ref(false);

const selectedNote = computed<Note | null>(
  () => notesStore.notes.find((note) => note.id === selectedId.value) ?? null,
);

const hasChanges = computed(() => {
  if (isNew.value) {
    return draft.title.trim().length > 0 || draft.content.trim().length > 0;
  }
  if (!selectedNote.value) return false;
  return draft.title !== selectedNote.value.title || draft.content !== selectedNote.value.content;
});

const canSave = computed(() => {
  if (notesStore.saving || notesStore.loading) return false;
  if (!draft.title.trim() || !draft.content.trim()) return false;
  return isNew.value || hasChanges.value;
});

const editorHeading = computed(() => (selectedNote.value ? "编辑笔记" : "新建笔记"));

function syncDraft(note: Note): void {
  draft.title = note.title;
  draft.content = note.content;
  confirmDelete.value = false;
  formError.value = "";
}

function selectNote(note: Note): void {
  selectedId.value = note.id;
  isNew.value = false;
  syncDraft(note);
}

function startNew(): void {
  selectedId.value = null;
  isNew.value = true;
  draft.title = "";
  draft.content = "";
  confirmDelete.value = false;
  formError.value = "";
}

async function handleAuthError(cause: unknown): Promise<boolean> {
  if (cause instanceof ApiError && cause.status === 401) {
    await router.replace({ name: "login", query: { redirect: "/notes" } });
    return true;
  }
  return false;
}

async function loadNotes(): Promise<void> {
  loadFailed.value = false;
  try {
    await notesStore.fetchNotes();
    if (notesStore.notes.length > 0) {
      selectNote(notesStore.notes[0]!);
    } else {
      startNew();
    }
  } catch (cause) {
    if (!(await handleAuthError(cause))) {
      loadFailed.value = true;
    }
  }
}

async function saveNote(): Promise<void> {
  if (notesStore.saving || notesStore.loading) return;
  formError.value = "";
  const title = draft.title.trim();
  const content = draft.content.trim();
  if (!title || !content) {
    formError.value = "标题和正文都不能为空。";
    return;
  }

  try {
    if (isNew.value || !selectedNote.value) {
      const note = await notesStore.createNote({ title, content });
      selectedId.value = note.id;
      isNew.value = false;
      syncDraft(note);
      toast.success("笔记已写入 D1");
    } else if (hasChanges.value) {
      const note = await notesStore.updateNote(selectedNote.value.id, { title, content });
      syncDraft(note);
      toast.success("修改已写入 D1");
    }
  } catch (cause) {
    if (!(await handleAuthError(cause))) {
      formError.value = errorMessage(cause, "保存笔记失败，请稍后重试");
    }
  }
}

async function removeNote(): Promise<void> {
  if (!selectedNote.value || notesStore.saving) return;
  const deletingId = selectedNote.value.id;
  formError.value = "";
  try {
    await notesStore.deleteNote(deletingId);
    toast.success("笔记已从 D1 删除");
    if (notesStore.notes.length > 0) {
      selectNote(notesStore.notes[0]!);
    } else {
      startNew();
    }
  } catch (cause) {
    confirmDelete.value = false;
    if (!(await handleAuthError(cause))) {
      formError.value = errorMessage(cause, "删除笔记失败，请稍后重试");
    }
  }
}

onMounted(loadNotes);
</script>

<template>
  <div class="page-wrap">
    <div class="container">
      <header class="page-head">
        <div class="page-head-copy">
          <span class="eyebrow">D1 · Private notes workspace</span>
          <h1 class="page-title">笔记工作台</h1>
          <p class="page-lead">把想法写进 Cloudflare D1。每一条查询都带上 owner_id 条件，其他账号即使猜到笔记 ID 也只能得到 404。</p>
        </div>
        <div class="page-chips">
          <span class="meta-chip"><Icon name="database" :size="15" /> 存储 <strong>D1 SQLite</strong></span>
          <span class="meta-chip"><Icon name="note" :size="15" /> 共 <strong>{{ notesStore.notes.length }}</strong> 条</span>
          <span class="meta-chip"><Icon name="lock" :size="15" /> 仅本人可读写</span>
        </div>
      </header>

      <div class="workspace-grid">
        <aside class="panel notes-panel" aria-label="笔记列表">
          <div class="notes-toolbar">
            <div class="notes-toolbar-title">
              <strong>我的笔记</strong>
              <small>{{ notesStore.notes.length }} ITEMS / OWNER SCOPED</small>
            </div>
            <button type="button" class="btn btn-primary btn-sm" :disabled="notesStore.loading" data-testid="new-note-btn" @click="startNew">
              <Icon name="plus" :size="16" /> 新建
            </button>
          </div>

          <div v-if="notesStore.loading" class="list-loading">
            <span class="spinner" aria-hidden="true"></span> 正在读取 D1…
          </div>
          <div v-else-if="loadFailed" class="notes-list-empty">
            <p>读取笔记失败，请检查网络后重试。</p>
            <button type="button" class="btn btn-outline btn-sm" style="margin-top: 10px" @click="loadNotes">
              <Icon name="refresh" :size="15" /> 重试
            </button>
          </div>
          <div v-else-if="notesStore.notes.length === 0" class="notes-list-empty">
            <p>还没有笔记。<br />在右侧写下第一条，然后保存到 D1。</p>
          </div>
          <div v-else class="notes-list" role="list">
            <button
              v-for="note in notesStore.notes"
              :key="note.id"
              type="button"
              class="note-item"
              :class="{ 'is-active': note.id === selectedId }"
              role="listitem"
              data-testid="note-item"
              :data-note-id="note.id"
              @click="selectNote(note)"
            >
              <span class="note-item-top">
                <span class="note-item-title">{{ note.title }}</span>
                <time :datetime="note.updatedAt" :title="formatDateTime(note.updatedAt)">{{ relativeTime(note.updatedAt) }}</time>
              </span>
              <span class="note-item-preview">{{ note.content }}</span>
            </button>
          </div>
        </aside>

        <section class="panel editor-panel" aria-label="笔记编辑器">
          <div class="editor-head">
            <div class="editor-title-wrap">
              <strong>{{ editorHeading }}</strong>
              <small v-if="selectedNote">
                ID {{ selectedNote.id.slice(0, 8) }}… · 创建 {{ formatDateTime(selectedNote.createdAt) }} · 更新 {{ formatDateTime(selectedNote.updatedAt) }}
              </small>
              <small v-else>NEW NOTE · 保存后写入 D1</small>
            </div>
            <StatusPill
              v-if="isNew && !hasChanges"
              label="空白草稿"
              tone="neutral"
            />
            <StatusPill
              v-else-if="hasChanges"
              label="有未保存修改"
              tone="warn"
            />
            <StatusPill v-else label="已与 D1 同步" tone="success" />
          </div>

          <div v-if="formError" class="form-alert" role="alert" data-testid="notes-error" style="margin-bottom: 15px">
            <Icon name="alert" :size="17" />
            <span>{{ formError }}</span>
          </div>

          <form class="editor-form" novalidate @submit.prevent="saveNote">
            <div class="field">
              <label class="field-label" for="note-title">标题 <small>最多 100 个字符</small></label>
              <input
                id="note-title"
                v-model="draft.title"
                class="input editor-title-input"
                type="text"
                maxlength="100"
                autocomplete="off"
                placeholder="给这条笔记一个清晰的名字"
                :disabled="notesStore.loading"
                data-testid="note-title-input"
              />
            </div>

            <div class="field">
              <div class="field-label">
                <label for="note-content">正文</label>
                <small class="mono">{{ draft.content.length }} / 5000</small>
              </div>
              <textarea
                id="note-content"
                v-model="draft.content"
                class="textarea editor-textarea"
                maxlength="5000"
                placeholder="写下想验证的内容、接口观察或部署记录…"
                :disabled="notesStore.loading"
                data-testid="note-content-input"
              ></textarea>
            </div>

            <div class="editor-actions">
              <div class="editor-actions-left">
                <span class="editor-hint"><Icon name="lock" :size="14" /> 保存时由后端绑定 owner_id = 当前用户</span>
              </div>
              <div class="editor-actions-right">
                <template v-if="selectedNote">
                  <button
                    v-if="!confirmDelete"
                    type="button"
                    class="btn btn-ghost btn-sm"
                    data-testid="note-delete-btn"
                    @click="confirmDelete = true"
                  >
                    <Icon name="trash" :size="15" /> 删除
                  </button>
                  <span v-else class="two-step">
                    <button
                      type="button"
                      class="btn btn-danger btn-sm"
                      :disabled="notesStore.saving"
                      data-testid="note-delete-confirm"
                      @click="removeNote"
                    >
                      确认删除
                    </button>
                    <button type="button" class="btn btn-ghost btn-sm" @click="confirmDelete = false">取消</button>
                  </span>
                </template>
                <button
                  type="submit"
                  class="btn btn-primary"
                  :disabled="!canSave"
                  data-testid="note-save-btn"
                >
                  <span v-if="notesStore.saving" class="spinner" aria-hidden="true"></span>
                  {{ isNew ? "创建笔记" : hasChanges ? "保存修改" : "已保存" }}
                </button>
              </div>
            </div>
          </form>
        </section>
      </div>

      <div class="limits-note">
        <Icon name="shield" :size="17" />
        <span>隔离策略：列表、读取、更新、删除均在 SQL 中同时匹配 <span class="mono">id</span> 与 <span class="mono">owner_id</span>；管理员角色只解锁汇总概览，不能读取或修改他人的私人笔记。</span>
      </div>
    </div>
  </div>
</template>
*** End Patch
