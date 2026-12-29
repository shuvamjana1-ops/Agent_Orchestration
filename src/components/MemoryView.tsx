import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Banner } from '@astryxdesign/core/Banner';
import { AlertTriangle, Bookmark, Check, Search, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api';
import type { MemoryItem } from '../types';
import { ConfirmMorphButton, type ConfirmButtonState } from './ConfirmMorphButton';
import HoldButton from './HoldButton';
import { ErrorNotice, NotesListSkeleton } from './StatusBadge';

export function MemoryView() {
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [scope, setScope] = useState('all');
  const [query, setQuery] = useState('');
  const [newScope, setNewScope] = useState('default');
  const [newCategory, setNewCategory] = useState<'knowledge' | 'preference' | 'episodic'>('knowledge');
  const [newContent, setNewContent] = useState('');
  const [confirmClearScope, setConfirmClearScope] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<ConfirmButtonState>('idle');
  const saveResetTimerRef = useRef<number | null>(null);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    return () => {
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current);
      }
    };
  }, []);

  const load = async (activeQuery = query, activeScope = scope, signal?: AbortSignal) => {
    try {
      const list = await api.listMemory(activeScope, activeQuery, signal);
      if (signal?.aborted) return;
      setItems(list);
      setError(null);
    } catch (err) {
      if (signal?.aborted || (err instanceof ApiError && err.code === 'aborted')) return;
      setError(err instanceof ApiError ? err.message : 'Could not load your notes.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      void load(query, scope, controller.signal);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [scope, query]);

  useEffect(() => {
    if (!newContent.trim()) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [newContent]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void load(query, scope);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saveState === 'loading') return;
    setError(null);
    setNotice(null);
    if (!newContent.trim()) {
      setSaveState('error');
      setError('Write a short note before saving.');
      return;
    }
    setSaveState('loading');
    try {
      await api.createMemory({
        scope: newScope.trim() || 'default',
        category: newCategory,
        content: newContent,
      });
      setNewContent('');
      setSaveState('success');
      setNotice('Note saved.');
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current);
      }
      saveResetTimerRef.current = window.setTimeout(() => {
        saveResetTimerRef.current = null;
        setSaveState('idle');
      }, 1400);
      await load();
    } catch (err) {
      setSaveState('error');
      setError(err instanceof ApiError ? err.message : 'Could not save this note.');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteMemory(id);
      setNotice('Note deleted.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete this note.');
    }
  };

  const handleClearScope = async () => {
    if (scope === 'all' || confirmClearScope !== scope) return;
    setError(null);
    try {
      const res = await api.clearMemoryScope(scope);
      setConfirmClearScope('');
      setNotice(`Removed ${res.deleted_count} note(s) from "${res.scope}".`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not clear this folder.');
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 md:py-6">
      <header className="space-y-2">
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight text-[var(--cc-text)] sm:text-[32px]">
          Notes
        </h1>
        <p className="text-[15px] text-[var(--cc-text-secondary)]">
          Facts and preferences saved privately for your future tasks.
        </p>
      </header>

      {error && <ErrorNotice message={error} />}
      {notice && (
        <Banner
          status="success"
          container="card"
          isDismissable
          onDismiss={() => setNotice(null)}
          title={notice}
        />
      )}

      {/* Simple single-focus note creator */}
      <section className="apple-surface rounded-2xl p-4 md:rounded-3xl md:p-8">
        <form onSubmit={handleSave} className="space-y-4">
          <h2 className="text-[16px] font-semibold text-[var(--cc-text)]">Add a note</h2>

          <textarea
            id="new-mem-content"
            aria-label="Note text"
            rows={2}
            value={newContent}
            onChange={(e) => {
              setNewContent(e.target.value);
              if (saveState === 'error') setSaveState('idle');
            }}
            placeholder="Write a helpful fact or preference to remember…"
            className="min-h-[96px] w-full resize-y rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] p-4 text-[16px] text-[var(--cc-text)] placeholder:text-[var(--cc-text-secondary)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:py-3 md:text-[15px]"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="new-mem-scope"
                className="block text-[13px] font-medium text-[var(--cc-text-secondary)]"
              >
                Folder
              </label>
              <input
                id="new-mem-scope"
                type="text"
                value={newScope}
                onChange={(e) => setNewScope(e.target.value)}
                className="h-12 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-4 text-[16px] text-[var(--cc-text)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:h-11 md:px-3 md:text-[14px]"
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="new-mem-cat"
                className="block text-[13px] font-medium text-[var(--cc-text-secondary)]"
              >
                Type
              </label>
              <select
                id="new-mem-cat"
                value={newCategory}
                onChange={(e) =>
                  setNewCategory(e.target.value as 'knowledge' | 'preference' | 'episodic')
                }
                className="h-12 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-4 text-[16px] text-[var(--cc-text)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] md:h-11 md:px-3 md:text-[14px]"
              >
                <option value="knowledge">Fact</option>
                <option value="preference">Preference</option>
                <option value="episodic">Past event</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <ConfirmMorphButton
              type="submit"
              state={saveState}
              idleLabel="Save note"
              loadingLabel="Saving…"
              successLabel="Saved"
              errorLabel="Try again"
              className="w-full text-[16px] sm:w-auto md:text-[14px]"
            />
          </div>
        </form>
      </section>

      {/* Search & folder filter */}
      <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <input
          id="filter-scope"
          type="text"
          aria-label="Filter by folder"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          placeholder="all or folder name"
          className="h-12 w-full rounded-full border border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] px-4 text-[16px] text-[var(--cc-text)] placeholder:text-[var(--cc-text-secondary)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] sm:h-11 sm:w-44 sm:text-[14px]"
        />
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cc-text-secondary)]"
            aria-hidden="true"
          />
          <input
            id="search-mem"
            type="text"
            aria-label="Search notes"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes…"
            className="h-12 w-full rounded-full border border-[var(--cc-border-subtle)] bg-[var(--cc-surface)] pl-11 pr-4 text-[16px] text-[var(--cc-text)] placeholder:text-[var(--cc-text-secondary)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] sm:h-11 sm:text-[14px]"
          />
        </div>
        <button
          type="submit"
          className="apple-secondary-btn inline-flex min-h-[48px] items-center justify-center rounded-full px-6 text-[15px] font-medium sm:min-h-[44px] sm:px-5 sm:text-[14px]"
        >
          Search
        </button>
      </form>

      {/* Notes list */}
      <AnimatePresence mode="wait" initial={false}>
        {loading ? (
          <motion.div
            key="notes-loading"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
            }
          >
            <NotesListSkeleton rows={3} />
          </motion.div>
        ) : items.length === 0 ? (
          <motion.section
            key="notes-empty"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="apple-surface flex flex-col items-center gap-4 rounded-2xl p-6 text-center md:gap-3 md:rounded-3xl md:p-12"
          >
            <Bookmark className="h-8 w-8 text-[var(--cc-text-secondary)]" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-[var(--cc-text)]">No notes found</h2>
            <p className="max-w-sm text-[14px] text-[var(--cc-text-secondary)]">
              Try a different search, or add a note above to remember it for future tasks.
            </p>
          </motion.section>
        ) : (
          <motion.section
            key="notes-list"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={
              shouldReduceMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="apple-surface overflow-hidden rounded-2xl md:rounded-3xl"
          >
            <ul className="divide-y divide-[var(--cc-border-subtle)]">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between md:px-6 md:py-5"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="break-words text-[15px] leading-relaxed text-[var(--cc-text)]">{item.content}</p>
                    <p className="break-words text-[12px] text-[var(--cc-text-secondary)]">
                      <span className="capitalize">
                        {item.category === 'knowledge'
                          ? 'Fact'
                          : item.category === 'preference'
                            ? 'Preference'
                            : 'Past event'}
                      </span>{' '}
                      · Folder: {item.scope}
                      {item.source_run_id ? ` · From task` : ' · Added by you'}
                    </p>
                  </div>
                  <HoldButton
                    doneLabel="Deleted"
                    icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    doneIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    backgroundColor="var(--cc-surface-alt)"
                    fillColor="var(--cc-primary)"
                    textColor="var(--cc-text)"
                    fillTextColor="var(--cc-primary-text)"
                    size="md"
                    radius={9999}
                    fillDirection="right"
                    holdTime={2000}
                    releaseTime={200}
                    pressScale={0.97}
                    wave
                    waveAmplitude={6}
                    glow
                    resetAfter={1200}
                    ariaLabel={`Hold to delete note ${item.id}`}
                    className="w-full shrink-0 sm:w-auto"
                    onHold={() => {
                      void handleDelete(item.id);
                    }}
                  >
                    Hold to delete
                  </HoldButton>
                </li>
              ))}
            </ul>
          </motion.section>
        )}
      </AnimatePresence>

      {scope.trim() && scope.trim().toLowerCase() !== 'all' && (
        <Banner
          status="error"
          container="card"
          icon={
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-[var(--cc-error-icon)]"
              aria-hidden="true"
            />
          }
          title={`Delete all notes in "${scope}"`}
          description={`Type "${scope}" below to confirm removing every note in this folder.`}
          className="rounded-2xl border border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]"
        >
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              aria-label={`Confirm folder name ${scope}`}
              value={confirmClearScope}
              onChange={(e) => setConfirmClearScope(e.target.value)}
              placeholder={`Type "${scope}"`}
              className="h-12 w-full rounded-full border border-[var(--cc-error-border)] bg-[var(--cc-surface-alt)] px-4 text-[16px] text-[var(--cc-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)] sm:h-11 sm:w-auto sm:text-[14px]"
            />
            <HoldButton
              doneLabel="Cleared"
              icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              doneIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
              backgroundColor="var(--cc-surface-alt)"
              fillColor="var(--cc-primary)"
              textColor="var(--cc-error-text)"
              fillTextColor="var(--cc-primary-text)"
              size="md"
              radius={9999}
              fillDirection="right"
              holdTime={2000}
              releaseTime={200}
              pressScale={0.97}
              wave
              waveAmplitude={6}
              glow
              resetAfter={1200}
              disabled={confirmClearScope !== scope}
              ariaLabel={`Hold to clear folder ${scope}`}
              className="w-full shrink-0 sm:w-auto"
              onHold={() => {
                void handleClearScope();
              }}
            >
              Hold to clear
            </HoldButton>
          </div>
        </Banner>
      )}
    </div>
  );
}
