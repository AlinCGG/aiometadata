// SPDX-License-Identifier: AGPL-3.0-or-later WITH AdditionRef-AIOMetadata-FSL-linking
// Copyright (C) 2021-2026 cedya77 and AIOMetadata contributors, see NOTICE
import { useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

interface Choice {
  value: string;
  label: string;
}

interface FilterProps {
  label: string;
  placeholder?: string;
  disabled?: boolean;
  single?: boolean;
  allowCustom?: boolean;
  options: readonly Choice[];
  value: string[];
  onChange: (choices: Choice[]) => void;
  search?: (query: string) => Promise<Choice[]>;
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function FilterMenu({
  label, placeholder, options, value, onChange, disabled, single, allowCustom, search,
}: FilterProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Choice[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const selected = new Set(value);
  const choices = new Map(options.map(option => [option.value, option]));
  // A saved selection can be absent from today's provider list or search results.
  for (const id of selected) if (!choices.has(id)) choices.set(id, { value: id, label: id });
  const term = query.trim();
  const match = normalize(term);
  const visible = !open ? [] : search && term
    ? Array.from(new Map((results || []).map(item => [item.value, item])).values())
    : Array.from(choices.values()).filter(item => normalize(item.label).includes(match));
  if (allowCustom && term && !visible.length) {
    visible.push({ value: term, label: term });
  }
  for (const item of visible) choices.set(item.value, item);
  const allChecked = visible.length > 0 && visible.every(item => selected.has(item.value));
  const emptyLabel = label.startsWith('Exclude ') ? 'None' : 'Any';
  const summary = selected.size > 1 ? `${selected.size} selected` : choices.get(value[0])?.label || emptyLabel;

  function changeQuery(next: string) {
    request.current++;
    setQuery(next);
    setResults(null);
    setLoading(false);
    setError(false);
    if (list.current) list.current.scrollTop = 0;
  }

  async function submitSearch() {
    if (!search || !term || loading) return;
    const id = ++request.current;
    setLoading(true);
    setError(false);
    try {
      const items = await search(term);
      if (request.current === id) setResults(items);
    } catch {
      if (request.current === id) setError(true);
    } finally {
      if (request.current === id) setLoading(false);
    }
  }

  function update(items: Choice[], checked: boolean) {
    const next = new Set(single ? [] : value);
    for (const item of items) {
      if (checked) next.add(item.value);
      else next.delete(item.value);
    }
    onChange(Array.from(next, id => choices.get(id)!));
  }

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) changeQuery('');
    else if (window.matchMedia('(pointer: fine)').matches) {
      requestAnimationFrame(() => {
        // A quick arrow key can move focus into the list before this frame.
        if (!list.current?.contains(document.activeElement)) input.current?.focus({ preventScroll: true });
      });
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={changeOpen}>
      <div className="relative min-w-0">
        <DropdownMenuTrigger disabled={disabled} aria-label={`${label}, ${summary}`}
          className="flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border bg-muted/50 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:ring-2 data-[state=open]:ring-blue-500/70 disabled:opacity-50">
          <span className={cn('truncate', selected.size ? 'pr-8' : 'text-muted-foreground')}>{summary}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
        </DropdownMenuTrigger>
        {selected.size > 0 && (
          <button type="button" aria-label={`Clear ${label}`} disabled={disabled}
            className="absolute inset-y-0 right-8 flex w-9 items-center justify-center text-muted-foreground hover:text-foreground"
            onClick={() => onChange([])}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
      <DropdownMenuContent align="start" collisionPadding={10} aria-label={label}
        className="flex w-[var(--radix-dropdown-menu-trigger-width)] min-w-[min(16rem,calc(100vw-20px))] flex-col overflow-hidden bg-popover p-0">
        <div className="flex shrink-0 items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input ref={input} type="search" autoComplete="off" aria-label={`Search ${label}`}
            placeholder={placeholder || `Search ${label.toLowerCase()}…`}
            className="h-11 w-full min-w-0 bg-transparent text-base outline-none md:text-sm"
            value={query} onChange={event => changeQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape' || event.key === 'Tab') return;
              event.stopPropagation();
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const rows = list.current?.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]');
                if (rows?.length) rows[event.key === 'ArrowDown' ? 0 : rows.length - 1].focus();
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                if (search && !results) void submitSearch();
                else list.current?.querySelector<HTMLElement>('[role="menuitemcheckbox"]')?.click();
              }
            }} />
          {search && (
            <button type="button" className="py-2 text-sm text-primary disabled:opacity-50" disabled={!term || loading}
              onClick={submitSearch}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Loading" /> : 'Search'}
            </button>
          )}
        </div>
        {!single && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b px-3 text-xs">
            <span className="text-muted-foreground" aria-live="polite">{selected.size} selected</span>
            {visible.length > 1 && (
              <button type="button" className="py-2.5 font-medium text-primary" onClick={() => update(visible, !allChecked)}>
                {allChecked ? 'Deselect' : 'Select'} {term ? 'matches' : 'all'}
              </button>
            )}
            <button type="button" className="py-2.5 font-medium" onClick={() => changeOpen(false)}>Done</button>
          </div>
        )}
        <div ref={list} className="max-h-64 min-h-0 overflow-y-auto overscroll-contain">
          {visible.map(item => (
            <DropdownMenuCheckboxItem key={item.value} checked={selected.has(item.value)} textValue={item.label}
              className={cn(
                'min-h-11 cursor-pointer rounded-none pl-10 hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                'data-[state=checked]:bg-indigo-500/10 data-[state=checked]:text-blue-700 dark:data-[state=checked]:text-blue-400',
                '[&>span]:left-3 [&>span]:size-4 [&>span]:rounded [&>span]:border [&>span]:border-muted-foreground/50',
                'data-[state=checked]:[&>span]:border-blue-500 data-[state=checked]:[&>span]:bg-blue-500 data-[state=checked]:[&>span]:text-white',
              )}
              onPointerMove={event => { if (document.activeElement === input.current) event.preventDefault(); }}
              onSelect={event => { if (!single) event.preventDefault(); }}
              onCheckedChange={checked => update([item], checked === true)}>
              {item.label}
            </DropdownMenuCheckboxItem>
          ))}
          {!visible.length && (
            <p className="px-3 py-4 text-sm text-muted-foreground" role="status">
              {loading ? 'Searching…' : error ? 'Search failed. Try again.' :
                search && !results ? 'Enter a name and press Search.' : 'No matches found.'}
            </p>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type MultiSelectProps = Omit<FilterProps, 'onChange' | 'search' | 'single'> & {
  onChange: (values: string[]) => void;
};

export function FilterMultiSelect({ onChange, ...props }: MultiSelectProps) {
  return <FilterMenu {...props} onChange={items => onChange(items.map(item => item.value))} />;
}

interface Item {
  id: number;
  label: string;
}

interface ItemFilterProps extends Pick<FilterProps, 'label' | 'placeholder' | 'disabled' | 'single'> {
  options?: Item[];
  value: Item[];
  onChange: (items: Item[]) => void;
  search?: (query: string) => Promise<Item[]>;
}

const asChoice = (item: Item): Choice => ({ value: String(item.id), label: item.label });

export function ItemFilter({ options = [], value, onChange, search, ...props }: ItemFilterProps) {
  return (
    <FilterMenu {...props} options={[...options, ...value].map(asChoice)}
      value={value.map(item => String(item.id))}
      search={search && (async query => (await search(query)).map(asChoice))}
      onChange={items => onChange(items.map(item => ({ id: Number(item.value), label: item.label })))} />
  );
}

interface PairProps extends Pick<ItemFilterProps, 'options' | 'search'> {
  group: string;
  include: Item[];
  exclude: Item[];
  setInclude: (items: Item[]) => void;
  setExclude: (items: Item[]) => void;
}

export function ItemFilterPair({ group, options, search, include, exclude, setInclude, setExclude }: PairProps) {
  function field(label: string, value: Item[], other: Item[], set: PairProps['setInclude'], setOther: PairProps['setExclude']) {
    return (
      <div className="space-y-2">
        <div className="text-sm font-medium">{label}</div>
        <ItemFilter label={label} options={options} value={value} search={search}
          placeholder={`Search ${group.toLowerCase()}…`}
          onChange={next => {
            const ids = new Set(next.map(item => item.id));
            set(next);
            setOther(other.filter(item => !ids.has(item.id)));
          }} />
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {field(`Include ${group}`, include, exclude, setInclude, setExclude)}
      {field(`Exclude ${group}`, exclude, include, setExclude, setInclude)}
    </div>
  );
}
