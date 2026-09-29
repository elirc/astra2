import { VoyageRepository, type Voyage } from './voyages';

const escape = (value: unknown) => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const errorText = (error: unknown) => error instanceof Error ? error.message : 'The operation could not be completed.';

/** A DOM controller. The repository, not a disabled button, owns the write rules. */
export class VoyageLibrary {
  private dialog = document.createElement('dialog');
  private rows: Voyage[] = [];
  private selected: Voyage | undefined;
  private view: 'list' | 'create' | 'edit' | 'delete' | 'replace' | 'load' = 'list';
  private title = '';
  private notes = '';
  private query = '';
  private archived = false;
  private page = 0;
  private busy = false;
  private message = '';
  private failed = false;
  private returnFocus: HTMLElement | null = null;

  constructor(private repository: VoyageRepository | null, private capture: () => string,
    private load: (raw: string) => Promise<void>) {
    this.dialog.className = 'voyage-library';
    this.dialog.setAttribute('aria-labelledby', 'voyage-heading');
    document.body.append(this.dialog);
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!this.busy) this.close();
    });
    this.dialog.addEventListener('input', event => {
      const input = event.target as HTMLInputElement;
      if (input.name === 'title') this.title = input.value;
      if (input.name === 'notes') this.notes = input.value;
    });
    this.dialog.addEventListener('submit', event => {
      event.preventDefault();
      if (this.busy) return;
      const form = event.target as HTMLFormElement;
      if (form.id === 'voyage-search') {
        this.query = String(new FormData(form).get('query') ?? '').slice(0, 100);
        this.page = 0; this.render();
      } else void this.perform(async () => {
        if (!this.repository) throw new Error('Storage is unavailable. Export your active game from Settings.');
        if (this.view === 'create') await this.repository.create(this.title, this.notes, this.capture());
        if (this.view === 'edit') await this.repository.edit(this.selected!.id, this.selected!.revision, this.title, this.notes);
        if (this.view === 'delete') await this.repository.delete(this.selected!.id, this.selected!.revision);
        if (this.view === 'replace') await this.repository.replace(this.selected!.id, this.selected!.revision, this.capture());
        if (this.view === 'load') {
          const saved = await this.repository.read(this.selected!.id);
          if (saved.voyage.revision !== this.selected!.revision) throw new Error('This checkpoint changed. Return to the list and review its latest version before loading.');
          await this.load(saved.raw);
          this.dialog.close();
          return;
        }
        this.view = 'list'; this.message = 'Change saved.';
        this.rows = await this.repository.list();
      });
    });
    this.dialog.addEventListener('click', event => {
      const button = (event.target as Element).closest<HTMLButtonElement>('[data-voyage-action]');
      if (!button || this.busy) return;
      const action = button.dataset.voyageAction;
      if (action === 'close') { this.close(); return; }
      if (action === 'back') { this.view = 'list'; this.message = ''; this.render(); return; }
      if (action === 'create') { this.view = 'create'; this.title = ''; this.notes = ''; this.message = ''; this.render(); this.dialog.querySelector<HTMLInputElement>('#voyage-title')?.focus(); return; }
      if (action === 'filter') { this.archived = !this.archived; this.page = 0; this.render(); return; }
      if (action === 'previous' || action === 'next') { this.page += action === 'next' ? 1 : -1; this.render(); return; }
      if (action === 'refresh') {
        void this.perform(async () => { this.rows = await this.repository!.list(); this.message = 'Library refreshed. Open an entry to review its current version.'; });
        return;
      }
      const selected = this.rows.find(row => row.id === button.dataset.id);
      if (!selected) return;
      this.selected = selected;
      this.message = '';
      if (action === 'edit' || action === 'delete' || action === 'replace' || action === 'load') {
        this.view = action; this.title = selected.title; this.notes = selected.notes; this.render();
        this.dialog.querySelector<HTMLElement>(action === 'edit' ? '#voyage-title' : '#voyage-editor button')?.focus(); return;
      }
      if (action === 'archive') {
        void this.perform(async () => {
          await this.repository!.archive(selected.id, selected.revision, !selected.archived);
          this.rows = await this.repository!.list(); this.message = selected.archived ? 'Checkpoint restored.' : 'Checkpoint archived; its snapshot is retained.';
        });
      }
      if (action === 'export') {
        void this.perform(async () => {
          const saved = await this.repository!.read(selected.id);
          downloadVoyage(saved.raw, saved.voyage.title);
          this.message = 'Saved snapshot exported. Title and notes stay in this library.';
        });
      }
    });
  }

  get isOpen() { return this.dialog.open; }

  async open() {
    this.returnFocus = document.activeElement as HTMLElement;
    this.view = 'list'; this.message = ''; this.query = ''; this.page = 0; this.archived = false;
    this.render(); this.dialog.showModal();
    await this.perform(async () => {
      if (!this.repository) throw new Error('Storage is unavailable. Close this library and export your active voyage from Settings.');
      this.rows = await this.repository.list();
      this.message = '';
    });
  }

  private close() {
    this.dialog.close();
    this.returnFocus?.focus();
  }

  private async perform(action: () => Promise<void>) {
    const previousView = this.view;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement.getAttribute('name') : null;
    this.busy = true; this.failed = false; this.message = 'Working…'; this.render();
    try { await action(); } catch (error) { this.failed = true; this.message = errorText(error); }
    finally {
      this.busy = false; this.render();
      if (this.dialog.open) {
        const selector = previousView === this.view && previousFocus ? `[name="${CSS.escape(previousFocus)}"]`
          : this.view === 'list' ? '[data-voyage-action="create"]' : '#voyage-editor button';
        this.dialog.querySelector<HTMLElement>(selector)?.focus();
      }
    }
  }

  private render() {
    const focused = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    const name = this.dialog.contains(focused) ? focused?.name : undefined;
    const selection = focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement ? focused.selectionStart : null;
    const action = (value: string, label: string, id = '', disabled = false) => `<button type="button" class="secondary small" data-voyage-action="${value}" data-id="${escape(id)}" ${this.busy || disabled ? 'disabled' : ''}>${label}</button>`;
    const rows = this.rows.filter(row => row.kind === 'checkpoint' && row.archived === this.archived &&
      `${row.title} ${row.notes} ${row.seed}`.toLowerCase().includes(this.query.toLowerCase()));
    const pages = Math.max(1, Math.ceil(rows.length / 8));
    this.page = Math.max(0, Math.min(this.page, pages - 1));
    let content = '';
    if (this.view === 'list') {
      content = `<div class="button-row">${action('create', 'Save a new checkpoint', '', !this.repository)}${action('refresh', 'Refresh library', '', !this.repository)}${action('filter', this.archived ? 'Show active' : 'Show archived')}</div>
        <form id="voyage-search" class="voyage-search"><label for="voyage-query">Search title, notes or seed</label><div class="button-row"><input id="voyage-query" name="query" maxlength="100" value="${escape(this.query)}"/><button class="secondary" ${this.busy ? 'disabled' : ''}>Search</button></div></form>
        <p>${this.archived ? 'Archived' : 'Active'} checkpoints: ${rows.length}. ${this.rows.filter(row => row.kind === 'checkpoint').length} / 50 total.</p>
        <div class="voyage-list">${rows.slice(this.page * 8, this.page * 8 + 8).map(row => `<article class="voyage-card" aria-label="${escape(row.title)}">
          <h3>${escape(row.title)}</h3><p class="voyage-notes">${escape(row.notes || 'No notes yet.')}</p>
          <dl><div><dt>World</dt><dd>${escape(row.seed)}</dd></div><div><dt>Snapshot</dt><dd>Day ${row.day} · ${row.buildings} buildings</dd></div><div><dt>Saved</dt><dd>${escape(new Date(row.savedAt).toLocaleString())}</dd></div><div><dt>Revision</dt><dd>${row.revision}</dd></div></dl>
          <div class="button-row">${action('edit', 'Edit details', row.id)}${action('load', 'Load checkpoint', row.id, row.archived)}${action('replace', 'Replace snapshot', row.id, row.archived)}${action('export', 'Export snapshot', row.id)}${action('archive', row.archived ? 'Restore' : 'Archive', row.id)}${row.archived ? action('delete', 'Delete permanently', row.id) : ''}</div></article>`).join('') || '<p class="voyage-empty">No matching checkpoints. Save your current voyage to start a collection.</p>'}</div>
        <div class="button-row">${action('previous', 'Previous page', '', this.page === 0)}<span>Page ${this.page + 1} of ${pages}</span>${action('next', 'Next page', '', this.page + 1 === pages)}</div>`;
    } else {
      const editing = this.view === 'create' || this.view === 'edit';
      const title = { create: 'Save current voyage', edit: 'Edit checkpoint details', delete: 'Delete this archived checkpoint?', replace: 'Replace the saved snapshot?', load: 'Load this checkpoint?' }[this.view];
      content = `<h3>${title}</h3>${editing ? '' : `<p><strong>${escape(this.selected!.title)}</strong> · revision ${this.selected!.revision}</p>`}
        <form id="voyage-editor">${editing ? `<label for="voyage-title">Checkpoint title</label><input id="voyage-title" name="title" required maxlength="80" value="${escape(this.title)}" ${this.busy ? 'disabled' : ''}/><label for="voyage-notes">Learning notes</label><textarea id="voyage-notes" name="notes" maxlength="2000" rows="6" ${this.busy ? 'disabled' : ''}>${escape(this.notes)}</textarea><p>${this.view === 'edit' ? 'Editing details preserves the saved world. Your draft stays here if another tab changed this checkpoint.' : 'Captures the paused game exactly as it is now. Use notes to record the experiment and what you learned.'}</p>` : `<p>${this.view === 'delete' ? 'This removes the checkpoint and its snapshot together. Export first if you want a backup. The active game is unaffected.' : this.view === 'replace' ? 'This overwrites only this checkpoint’s world with your current paused game. Its title and notes remain. Export the previous snapshot first if you need it.' : 'This replaces the active game and saves it to the automatic slot. Unsaved active progress will be replaced. Cancel and save a separate checkpoint first if needed.'}</p>`}
        <div class="button-row"><button class="primary" ${this.busy || !this.repository ? 'disabled' : ''}>${editing ? 'Save checkpoint' : this.view === 'delete' ? 'Confirm delete' : this.view === 'replace' ? 'Confirm replacement' : 'Confirm load'}</button>${action('back', 'Back to library')}</div></form>`;
    }
    this.dialog.innerHTML = `<header><span class="eyebrow">YOUR VOYAGE COLLECTION</span><h2 id="voyage-heading">Voyage library</h2><p>The simulation is paused. Snapshots stay in this browser and origin; export copies for backup.</p>${action('close', 'Close library')}</header><p class="voyage-message ${this.failed ? 'failed' : ''}" role="${this.failed ? 'alert' : 'status'}">${escape(this.message)}</p>${content}`;
    if (name && !this.busy) {
      const next = this.dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${CSS.escape(name)}"]`);
      next?.focus();
      if (selection !== null) next?.setSelectionRange(selection, selection);
    }
  }
}

export function downloadVoyage(raw: string, title: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `tidebound-${title.replace(/[^a-z0-9_-]/gi, '-').slice(0, 80)}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
