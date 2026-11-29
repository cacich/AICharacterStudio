import { defineStore } from "pinia";
import { published } from './catalogSync';
import { act, read, mergeCatalogRows, type CatalogSnapshot, type RecordRow as Entry } from "./api";
export type { RecordRow as Entry } from "./api";
export { fileBytes as imageBytes } from "./api";
let latestRead = 0;
let retryRead: number | undefined;
let lastReadError = "";
export async function projectRecords(character: string, signal?: AbortSignal): Promise<Entry[]> {
  return read<Entry[]>("/api/records?character=" + encodeURIComponent(character), { signal });
}

export const useStudio = defineStore("studio", {
  state: () => ({
    rows: [] as Entry[],
    recordsCursor: "",
    recordsOwner: "",
    character: localStorage.getItem("studio.character") || "",
    error: "",
    notice: "",
  }),
  actions: {
    async refresh() {
      window.clearTimeout(retryRead);
      const request = ++latestRead;
      const selected = this.character;
      const query = new URLSearchParams({scope:"project", sync:"1", character:selected});
      if (this.recordsOwner === selected && this.recordsCursor) query.set("since",this.recordsCursor);
      let response: CatalogSnapshot | Entry[];
      try {
        response = await read<CatalogSnapshot | Entry[]>("/api/records?" + query);
      } catch (err) {
        if (request !== latestRead || this.character !== selected) return;
        lastReadError = String(err);
        this.error = lastReadError;
        retryRead = window.setTimeout(() => { void this.refresh().catch(() => {}); }, 2000);
        throw err;
      }
      if (request !== latestRead || this.character !== selected) return;
      if (lastReadError && this.error === lastReadError) this.error = "";
      lastReadError = "";
      const rows = Array.isArray(response) ? response : mergeCatalogRows(this.rows, response);
      this.recordsOwner = selected;
      this.recordsCursor = Array.isArray(response) ? "" : response.cursor;
      this.rows = rows;
      if (!rows.some(r => r.kind === "character" && r.id === selected)) {
        const next = rows.find(r => r.kind === "character")?.id || "";
        if (next !== selected) await this.select(next);
      }
    },
    async select(id: string) {
      this.character = id;
      localStorage.setItem("studio.character", id);
      await this.refresh();
    },
    async act(op: string, p: Record<string, any>) {
      this.error = "";
      const value = await act(op, { ...p, character: this.character }, false);
      published(op, p, true);
      await this.refresh();
      return value;
    },
  },
});
