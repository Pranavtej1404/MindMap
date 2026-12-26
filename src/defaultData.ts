import type { MindNode } from './types';

export const ROOT_ID = 'root';

export function createStarterNodes(): Record<string, MindNode> {
  const now = Date.now();
  const list: Array<Omit<MindNode, 'updatedAt' | 'deletedAt'>> = [
    {
      id: ROOT_ID,
      parentId: null,
      title: 'My Hub',
      description: 'Every mind map connects here. Double-click any branch to zoom in, or hover to trace its path home.',
      links: [],
      extras: {},
      sortOrder: 0,
    },
    {
      id: 'projects',
      parentId: ROOT_ID,
      title: 'Projects',
      description: 'Active builds, side experiments, and ideas to ship.',
      links: ['learning'],
      extras: { tag: 'Active', linkNotes: { learning: 'Applied research' } },
      sortOrder: 1,
    },
    {
      id: 'p-mindmapper',
      parentId: 'projects',
      title: 'MindMapper',
      description: 'Personal AMOLED hub-and-spoke mind mapping PWA synced between laptop and phone.',
      links: ['l-sync'],
      extras: {
        pin: true,
        tag: 'WIP',
        showDesc: true,
        linkNotes: { 'l-sync': 'Powers offline sync' },
        checklist: [
          { id: 'ck-1', text: 'True-black AMOLED theme', done: true },
          { id: 'ck-2', text: '4-way scrollable mobile map', done: true },
          { id: 'ck-3', text: 'Connect private Supabase sync', done: false },
        ],
      },
      sortOrder: 1,
    },
    {
      id: 'p-ideas',
      parentId: 'projects',
      title: 'Idea Backlog',
      description: 'Quick sparks to evaluate later.',
      links: [],
      extras: { tag: 'Idea' },
      sortOrder: 2,
    },
    {
      id: 'career',
      parentId: ROOT_ID,
      title: 'Career',
      description: 'Goals, skills, and milestones.',
      links: [],
      extras: {},
      sortOrder: 2,
    },
    {
      id: 'c-goals',
      parentId: 'career',
      title: '2026 Goals',
      description: 'Focus on shipping polished end-to-end projects.',
      links: ['projects'],
      extras: { task: { done: false }, tag: 'Goal' },
      sortOrder: 1,
    },
    {
      id: 'learning',
      parentId: ROOT_ID,
      title: 'Learning',
      description: 'Notes from books, articles, and deep-dives.',
      links: ['projects'],
      extras: {},
      sortOrder: 3,
    },
    {
      id: 'l-sync',
      parentId: 'learning',
      title: 'Local-First Apps',
      description: 'Fast offline writes with automatic background sync across devices.',
      links: ['p-mindmapper'],
      extras: { pin: true, link: 'https://supabase.com/docs/guides/realtime' },
      sortOrder: 1,
    },
    {
      id: 'health',
      parentId: ROOT_ID,
      title: 'Health',
      description: 'Training plans, habits, and sleep.',
      links: [],
      extras: {},
      sortOrder: 4,
    },
    {
      id: 'finance',
      parentId: ROOT_ID,
      title: 'Finance',
      description: 'Budget, savings goals, and long-term investments.',
      links: [],
      extras: {},
      sortOrder: 5,
    },
    {
      id: 'travel',
      parentId: ROOT_ID,
      title: 'Travel',
      description: 'Trips, itineraries, and reusable packing lists.',
      links: [],
      extras: {},
      sortOrder: 6,
    },
  ];

  const record: Record<string, MindNode> = {};
  for (const item of list) {
    record[item.id] = {
      ...item,
      updatedAt: now,
      deletedAt: null,
    };
  }
  return record;
}
