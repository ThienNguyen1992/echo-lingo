'use client';

import { TOPIC_CATEGORIES, TOPIC_LEVELS } from '@echo-lingo/contracts';
import type { TopicCategory, TopicLevel } from '@echo-lingo/contracts';
import type { ReactNode } from 'react';

import { CategoryIcon } from '@/components/topics/category-picture';
import { CATEGORY_LABEL } from '@/lib/topics/topic-copy';
import { cn } from '@/lib/utils';

/** One row of choices; the chosen one is `aria-pressed`, and choosing it again clears it. */
function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; text: string; icon?: ReactNode }[];
  value: T | '';
  onChange: (value: T | '') => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{label}</span>
      <button
        type="button"
        aria-pressed={value === ''}
        onClick={() => onChange('')}
        className={chip(value === '')}
      >
        Tất cả
      </button>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={chip(value === option.value)}
        >
          {option.icon}
          {option.text}
        </button>
      ))}
    </div>
  );
}

function chip(active: boolean): string {
  return cn(
    'flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
    active
      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
      : 'bg-card hover:border-primary hover:bg-accent',
  );
}

/** T032 (FR-004, FR-005): level and category choices and the title search of the library. */
export function TopicFilters({
  level,
  category,
  q,
  onLevel,
  onCategory,
  onQuery,
}: {
  level: TopicLevel | '';
  category: TopicCategory | '';
  q: string;
  onLevel: (level: TopicLevel | '') => void;
  onCategory: (category: TopicCategory | '') => void;
  onQuery: (q: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Chips
        label="Trình độ"
        options={TOPIC_LEVELS.map((value) => ({ value, text: value }))}
        value={level}
        onChange={onLevel}
      />
      <Chips
        label="Nhóm"
        options={TOPIC_CATEGORIES.map((value) => ({
          value,
          text: CATEGORY_LABEL[value],
          icon: <CategoryIcon category={value} />,
        }))}
        value={category}
        onChange={onCategory}
      />
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground">Tìm chủ đề</span>
        <input
          type="search"
          value={q}
          maxLength={60}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Ví dụ: hotel"
          className="w-full max-w-sm rounded-lg border bg-card px-3 py-2"
        />
      </label>
    </div>
  );
}
