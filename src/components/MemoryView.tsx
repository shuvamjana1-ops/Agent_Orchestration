import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { AlertTriangle, Check, Database, Plus, Search, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api';
import type { MemoryItem } from '../types';
import HoldButton from './HoldButton';
import { ErrorNotice } from './StatusBadge';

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
  const [saving, setSaving] = useState(false);

  const load = async (activeQuery = query, activeScope = scope, signal?: AbortSignal) => {
    try {
      const list = await api.listMemory(activeScope, activeQuery, signal);
      if (signal?.aborted) return;
      setItems(list);
      setError(null);
    } catch (err) {
      if (signal?.aborted || (err instanceof ApiError && err.code === 'aborted')) return;
      setError(err instanceof ApiError ? err.message : 'Unable to load memory items.');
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
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await api.createMemory({
        scope: newScope.trim() || 'default',
        category: newCategory,
        content: newContent,
      });
      setNewContent('');
      setNotice('Saved scoped memory item.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save memory.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteMemory(id);
      setNotice(`Deleted memory item ${id}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete memory item.');
    }
  };

  const handleClearScope = async () => {
    if (scope === 'all' || confirmClearScope !== scope) return;
    setError(null);
    try {
      const res = await api.clearMemoryScope(scope);
      setConfirmClearScope('');
      setNotice(`Cleared ${res.deleted_count} item(s) in scope '${res.scope}'.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not clear scope.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <Heading level={1} className="text-2xl font-semibold tracking-tight text-[var(--cc-text)]">
          Memory
        </Heading>
        <Text color="secondary" className="mt-1 block text-sm text-[var(--cc-text-secondary)]">
          Inspect, search, add, and delete owner-scoped long-term memory. Secrets and hidden chain-of-thought are blocked before storage.
        </Text>
      </div>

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

      <Card padding={5} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
        <form onSubmit={handleSave} className="space-y-3">
          <Heading level={2} className="text-sm font-semibold text-[var(--cc-text)]">
            Save memory note
          </Heading>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-mem-scope" className="block text-xs font-medium text-[var(--cc-text-secondary)]">
                Scope
              </label>
              <input
                id="new-mem-scope"
                type="text"
                value={newScope}
                onChange={(e) => setNewScope(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-3 font-mono text-sm text-[var(--cc-text)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)]"
              />
            </div>
            <div>
              <label htmlFor="new-mem-cat" className="block text-xs font-medium text-[var(--cc-text-secondary)]">
                Category
              </label>
              <select
                id="new-mem-cat"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as 'knowledge' | 'preference' | 'episodic')}
                className="mt-1 h-10 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-3 text-sm text-[var(--cc-text)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)]"
              >
                <option value="knowledge">Knowledge</option>
                <option value="preference">Preference</option>
                <option value="episodic">Episodic</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="new-mem-content" className="block text-xs font-medium text-[var(--cc-text-secondary)]">
              Content
            </label>
            <textarea
              id="new-mem-content"
              rows={2}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Concise fact or preference to remember within this scope…"
              className="mt-1 w-full rounded-xl border border-[var(--cc-border)] bg-[var(--cc-surface-alt)] px-3 py-2 text-sm text-[var(--cc-text)] placeholder:text-[var(--cc-placeholder)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)]"
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={saving}
            isDisabled={saving}
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            label={saving ? 'Saving…' : 'Save memory'}
          />
        </form>
      </Card>

      <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="sm:w-48">
          <label htmlFor="filter-scope" className="sr-only">
            Filter scope
          </label>
          <input
            id="filter-scope"
            type="text"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            placeholder="all or scope name"
            className="h-10 w-full rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface)] px-4 font-mono text-sm text-[var(--cc-text)] placeholder:text-[var(--cc-placeholder)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)]"
          />
        </div>
        <div className="relative flex-1">
          <label htmlFor="search-mem" className="sr-only">
            Search memory content
          </label>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cc-accent)]" aria-hidden="true" />
          <input
            id="search-mem"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search saved memory…"
            className="h-10 w-full rounded-full border border-[var(--cc-border)] bg-[var(--cc-surface)] pl-10 pr-4 text-sm text-[var(--cc-text)] placeholder:text-[var(--cc-placeholder)] focus:border-[var(--cc-border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)]"
          />
        </div>
        <Button type="submit" variant="secondary" label="Filter" />
      </form>

      {loading ? (
        <Card padding={5} className="cc-liquid-surface space-y-4 rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <div className="flex items-center justify-between">
            <div className="h-4 w-32 animate-pulse rounded-full bg-[var(--cc-skeleton)]" />
            <div className="h-4 w-20 animate-pulse rounded-full bg-[var(--cc-skeleton)]" />
          </div>
          <div className="space-y-2">
            <div className="h-3.5 w-full animate-pulse rounded-full bg-[var(--cc-skeleton-soft)]" />
            <div className="h-3 w-3/4 animate-pulse rounded-full bg-[var(--cc-skeleton-soft)]" />
          </div>
          <div className="flex items-center justify-between pt-2">
            <div className="h-4 w-24 animate-pulse rounded-full bg-[var(--cc-skeleton)]" />
            <div className="h-8 w-16 animate-pulse rounded-full bg-[var(--cc-skeleton)]" />
          </div>
        </Card>
      ) : items.length === 0 ? (
        <Card padding={6} className="cc-liquid-surface rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <EmptyState
            icon={<Database className="h-8 w-8 text-[var(--cc-accent)]" aria-hidden="true" />}
            title="No memory items found"
            description="No memory items matched this scope and search query."
          />
        </Card>
      ) : (
        <Card padding={0} className="cc-liquid-surface overflow-hidden rounded-2xl border border-[var(--cc-border)] bg-[var(--cc-surface)]">
          <ul className="divide-y divide-[var(--cc-border-subtle)]">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-sm leading-relaxed text-[var(--cc-text)]">{item.content}</p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--cc-text-secondary)]">
                    <span className="font-medium capitalize text-[var(--cc-accent)]">{item.category}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="font-mono tabular-nums">{item.id}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span className="font-mono">scope:{item.scope}</span>
                    <span aria-hidden="true">&middot;</span>
                    <span>source:{item.source_run_id ? item.source_run_id : 'manual'}</span>
                  </div>
                </div>
                <HoldButton
                  doneLabel="Deleted"
                  icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  doneIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                  backgroundColor="var(--cc-surface-alt)"
                  fillColor="var(--cc-primary)"
                  textColor="var(--cc-text)"
                  fillTextColor="var(--cc-primary-text)"
                  size="sm"
                  radius={9999}
                  fillDirection="right"
                  holdTime={2000}
                  releaseTime={200}
                  pressScale={0.97}
                  wave
                  waveAmplitude={6}
                  glow
                  resetAfter={1200}
                  ariaLabel={`Hold to delete memory ${item.id}`}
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
        </Card>
      )}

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
          title={`Clear scope "${scope}"`}
          description={`Type "${scope}" below to confirm deleting every active memory item in this scope.`}
          className="border border-[var(--cc-error-border)] bg-[var(--cc-error-bg)] text-[var(--cc-error-text)]"
        >
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              aria-label={`Confirm scope name ${scope}`}
              value={confirmClearScope}
              onChange={(e) => setConfirmClearScope(e.target.value)}
              placeholder={`Type "${scope}" to confirm`}
              className="h-9 rounded-full border border-[var(--cc-error-border)] bg-[var(--cc-surface-alt)] px-4 font-mono text-sm text-[var(--cc-text)] focus:outline-none focus:ring-2 focus:ring-[var(--cc-accent-ring)]"
            />
            <HoldButton
              doneLabel="Cleared"
              icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              doneIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
              backgroundColor="var(--cc-surface-alt)"
              fillColor="var(--cc-primary)"
              textColor="var(--cc-error-text)"
              fillTextColor="var(--cc-primary-text)"
              size="sm"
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
              ariaLabel={`Hold to clear scope ${scope}`}
              className="w-full shrink-0 sm:w-auto"
              onHold={() => {
                void handleClearScope();
              }}
            >
              Hold to clear &ldquo;{scope}&rdquo;
            </HoldButton>
          </div>
        </Banner>
      )}
    </div>
  );
}
