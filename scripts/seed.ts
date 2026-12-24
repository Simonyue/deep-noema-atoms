import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { eq } from 'drizzle-orm';
import { getDb, projects, snapshots, messages, appRecords } from '../src/lib/db';
import type { ProjectFile } from '../src/lib/types';

const SPRINTFLOW_FILES: ProjectFile[] = [
  {
    path: 'src/types.ts',
    content: `export type TaskStatus = 'todo' | 'doing' | 'done';
export type TaskPriority = 'high' | 'medium' | 'low';

export interface TaskItem {
  id: string;
  title: string;
  assignee: string;
  status: TaskStatus;
  priority: TaskPriority;
  createdAt?: string;
}
`,
  },
  {
    path: 'src/components/TaskCard.tsx',
    content: `import React from 'react';
import { ArrowRight, CheckCircle2, Clock, Trash2, User } from 'lucide-react';
import type { TaskItem, TaskStatus } from '../types';

const PRIORITY_STYLES: Record<TaskItem['priority'], string> = {
  high: 'bg-rose-50 text-rose-700 border-rose-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-zinc-100 text-zinc-600 border-zinc-200',
};

const PRIORITY_LABELS: Record<TaskItem['priority'], string> = {
  high: '高优先级',
  medium: '中优先级',
  low: '低优先级',
};

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  todo: 'doing',
  doing: 'done',
  done: 'todo',
};

export function TaskCard({
  task,
  onMove,
  onDelete,
}: {
  task: TaskItem;
  onMove: (id: string, nextStatus: TaskStatus) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="group rounded-xl border border-zinc-200 bg-white p-3.5 shadow-2xs hover:border-indigo-300 transition space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-sm font-medium text-zinc-900 leading-snug">{task.title}</h4>
        <button
          onClick={() => onDelete(task.id)}
          className="opacity-0 group-hover:opacity-100 p-1 rounded text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition"
          title="删除任务"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span
            className={\`px-2 py-0.5 rounded-md border text-[11px] font-medium \${PRIORITY_STYLES[task.priority]}\`}
          >
            {PRIORITY_LABELS[task.priority]}
          </span>
          <span className="inline-flex items-center gap-1 text-zinc-500 text-[11px]">
            <User className="w-3 h-3" />
            {task.assignee}
          </span>
        </div>

        <button
          onClick={() => onMove(task.id, NEXT_STATUS[task.status])}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-50 hover:bg-indigo-50 text-zinc-600 hover:text-indigo-700 border border-zinc-200/80 text-[11px] font-medium transition"
        >
          {task.status === 'done' ? (
            <>
              <Clock className="w-3 h-3" /> 重开
            </>
          ) : task.status === 'doing' ? (
            <>
              <CheckCircle2 className="w-3 h-3" /> 完成
            </>
          ) : (
            <>
              开始 <ArrowRight className="w-3 h-3" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
`,
  },
  {
    path: 'src/App.tsx',
    content: `import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Layers, Plus, Search, Sparkles } from 'lucide-react';
import { TaskCard } from './components/TaskCard';
import type { TaskItem, TaskPriority, TaskStatus } from './types';

declare global {
  interface Window {
    atomsDB: {
      list<T = any>(collection: string): Promise<T[]>;
      create<T = any>(collection: string, data: Omit<T, 'id'>): Promise<T>;
      update<T = any>(collection: string, id: string, patch: Partial<T>): Promise<T>;
      remove(collection: string, id: string): Promise<{ deleted: boolean }>;
    };
  }
}

const COLUMNS: { key: TaskStatus; label: string; dot: string }[] = [
  { key: 'todo', label: '待办事项', dot: 'bg-zinc-400' },
  { key: 'doing', label: '进行中', dot: 'bg-indigo-500' },
  { key: 'done', label: '已完成', dot: 'bg-emerald-500' },
];

export default function App() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('Alex');
  const [priority, setPriority] = useState<TaskPriority>('high');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    window.atomsDB
      .list<TaskItem>('tasks')
      .then((rows) => setTasks(rows))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (search.trim() && !t.title.toLowerCase().includes(search.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [tasks, priorityFilter, search]);

  const completionRate = tasks.length
    ? Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100)
    : 0;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      const created = await window.atomsDB.create<TaskItem>('tasks', {
        title: title.trim(),
        assignee: assignee.trim() || 'Alex',
        status: 'todo',
        priority,
      });
      setTasks((prev) => [created, ...prev]);
      setTitle('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMove = async (id: string, nextStatus: TaskStatus) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status: nextStatus } : t)));
    await window.atomsDB.update<TaskItem>('tasks', id, { status: nextStatus });
  };

  const handleDelete = async (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    await window.atomsDB.remove('tasks', id);
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 p-5 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-zinc-200">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <Layers className="w-4 h-4" />
              </div>
              <h1 className="text-xl font-semibold tracking-tight">SprintFlow 团队任务看板</h1>
            </div>
            <p className="text-xs text-zinc-500">
              实时接入 Atoms Cloud DB（Neon PostgreSQL），新增与流转状态刷新后永久保存
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-3.5 py-2 rounded-xl border border-zinc-200 bg-white flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <div className="text-xs">
                <div className="text-zinc-400">迭代完成率</div>
                <div className="font-semibold font-mono tabular-nums text-zinc-900">
                  {completionRate}% ({tasks.filter((t) => t.status === 'done').length}/{tasks.length})
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Quick Create Form */}
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-zinc-200 bg-white p-3.5 flex flex-wrap items-center gap-2.5 shadow-2xs"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="输入新任务标题（写入云端 tasks 表）..."
            className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-zinc-200 bg-zinc-50/70 text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          <input
            type="text"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            placeholder="负责人"
            className="w-28 px-3 py-2 rounded-lg border border-zinc-200 bg-zinc-50/70 text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="px-3 py-2 rounded-lg border border-zinc-200 bg-zinc-50/70 text-xs focus:bg-white focus:outline-none"
          >
            <option value="high">高优先级</option>
            <option value="medium">中优先级</option>
            <option value="low">低优先级</option>
          </select>
          <button
            type="submit"
            disabled={!title.trim() || submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 transition disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            添加任务
          </button>
        </form>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索任务关键词..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            {(['all', 'high', 'medium', 'low'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPriorityFilter(p)}
                className={\`px-2.5 py-1 rounded-lg border transition \${
                  priorityFilter === p
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                }\`}
              >
                {p === 'all' ? '全部' : p === 'high' ? '高优' : p === 'medium' ? '中优' : '低优'}
              </button>
            ))}
          </div>
        </div>

        {/* Columns */}
        {loading ? (
          <div className="py-16 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
            <Sparkles className="w-4 h-4 animate-pulse text-indigo-500" />
            正在从 Cloud DB 加载任务...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {COLUMNS.map((col) => {
              const colTasks = filtered.filter((t) => t.status === col.key);
              return (
                <section
                  key={col.key}
                  className="rounded-2xl border border-zinc-200/90 bg-zinc-100/70 p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800">
                      <span className={\`w-2 h-2 rounded-full \${col.dot}\`} />
                      {col.label}
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-zinc-200 text-[11px] font-mono text-zinc-500">
                      {colTasks.length}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {colTasks.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-zinc-300/80 py-8 text-center text-xs text-zinc-400">
                        暂无任务
                      </div>
                    ) : (
                      colTasks.map((task) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          onMove={handleMove}
                          onDelete={handleDelete}
                        />
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
`,
  },
];

const LEDGERPULSE_FILES: ProjectFile[] = [
  {
    path: 'src/types.ts',
    content: `export interface ExpenseItem {
  id: string;
  title: string;
  category: '餐饮' | '交通' | '工具订阅' | '购物' | '其他';
  amount: number;
  date: string;
}
`,
  },
  {
    path: 'src/components/ExpenseChart.tsx',
    content: `import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { ExpenseItem } from '../types';

export function ExpenseChart({ items }: { items: ExpenseItem[] }) {
  const byCategory = items.reduce<Record<string, number>>((acc, item) => {
    acc[item.category] = (acc[item.category] || 0) + Number(item.amount || 0);
    return acc;
  }, {});

  const data = Object.entries(byCategory).map(([category, total]) => ({
    category,
    total: Number(total.toFixed(2)),
  }));

  if (data.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-xs text-zinc-400">
        添加支出后自动生成分类柱状图
      </div>
    );
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
          <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#71717a' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 11, fill: '#71717a' }} axisLine={false} tickLine={false} />
          <Tooltip
            formatter={(value: number) => [\`¥\${value.toFixed(2)}\`, '分类支出']}
            contentStyle={{ borderRadius: 10, borderColor: '#e4e4e7', fontSize: 12 }}
          />
          <Bar dataKey="total" fill="#4f46e5" radius={[6, 6, 0, 0]} maxBarSize={44} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
`,
  },
  {
    path: 'src/App.tsx',
    content: `import React, { useEffect, useState } from 'react';
import { BarChart3, DollarSign, Plus, Trash2, TrendingUp } from 'lucide-react';
import { ExpenseChart } from './components/ExpenseChart';
import type { ExpenseItem } from './types';

declare global {
  interface Window {
    atomsDB: {
      list<T = any>(collection: string): Promise<T[]>;
      create<T = any>(collection: string, data: Omit<T, 'id'>): Promise<T>;
      remove(collection: string, id: string): Promise<{ deleted: boolean }>;
    };
  }
}

const MONTHLY_BUDGET = 3000;
const CATEGORIES: ExpenseItem['category'][] = ['餐饮', '交通', '工具订阅', '购物', '其他'];

export default function App() {
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseItem['category']>('餐饮');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    window.atomsDB.list<ExpenseItem>('expenses').then(setExpenses);
  }, []);

  const totalSpent = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const remaining = Math.max(0, MONTHLY_BUDGET - totalSpent);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !num || num <= 0 || saving) return;
    setSaving(true);
    try {
      const created = await window.atomsDB.create<ExpenseItem>('expenses', {
        title: title.trim(),
        category,
        amount: num,
        date: new Date().toISOString().slice(0, 10),
      });
      setExpenses((prev) => [created, ...prev]);
      setTitle('');
      setAmount('');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setExpenses((prev) => prev.filter((item) => item.id !== id));
    await window.atomsDB.remove('expenses', id);
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 p-5 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-indigo-600" />
              LedgerPulse 个人记账仪表盘
            </h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              实时图表统计 + Neon PostgreSQL 云端账本持久化
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-xs font-medium text-indigo-700">
            月度预算 ¥{MONTHLY_BUDGET}
          </span>
        </header>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-1">
            <div className="text-xs text-zinc-500 flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-indigo-500" /> 本月累计支出
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums">
              ¥{totalSpent.toFixed(2)}
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-1">
            <div className="text-xs text-zinc-500 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" /> 剩余可用预算
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-600">
              ¥{remaining.toFixed(2)}
            </div>
          </div>
          <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-1">
            <div className="text-xs text-zinc-500">已记录账单笔数</div>
            <div className="text-2xl font-semibold font-mono tabular-nums">{expenses.length} 笔</div>
          </div>
        </div>

        {/* Chart + Add Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold">分类支出统计</h2>
            <ExpenseChart items={expenses} />
          </div>

          <form
            onSubmit={handleAdd}
            className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-5 space-y-3.5 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <h2 className="text-sm font-semibold">新增一笔支出</h2>
              <div className="space-y-1">
                <label className="text-xs text-zinc-500">消费项目</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="例如：Cursor Pro 订阅、手冲咖啡..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-500">金额 (元)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="38.5"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 text-xs font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-500">分类</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseItem['category'])}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 text-xs focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <button
              type="submit"
              disabled={saving || !title.trim() || !amount}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 transition disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" /> 记一笔（同步至 Cloud DB）
            </button>
          </form>
        </div>

        {/* Expense Table */}
        <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-100 text-sm font-semibold">
            最近消费明细
          </div>
          <div className="divide-y divide-zinc-100">
            {expenses.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-zinc-50/70 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 font-medium shrink-0">
                    {item.category}
                  </span>
                  <span className="font-medium text-zinc-900 truncate">{item.title}</span>
                  <span className="text-zinc-400 font-mono hidden sm:inline">{item.date}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                    -¥{Number(item.amount).toFixed(2)}
                  </span>
                  <button
                    onClick={() => handleDelete(item.id)}
                    className="p-1 rounded text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
`,
  },
];

async function seed() {
  const db = getDb();

  // 1. Seed SprintFlow Featured Project
  const p1Id = 'demo_sprintflow';
  const existing1 = await db.select().from(projects).where(eq(projects.id, p1Id)).limit(1);
  if (existing1.length === 0) {
    const snap1Id = 'snap_demo_sprintflow_v1';
    await db.insert(projects).values({
      id: p1Id,
      workspaceId: 'featured_system',
      title: 'SprintFlow 团队任务看板',
      description: '多文件 React + Cloud DB 实时持久化任务看板，支持新增任务、优先级筛选与三列状态流转。',
      slug: 'sprintflow',
      publishedSnapshotId: snap1Id,
      publishedAt: new Date(),
      isFeatured: true,
    });
    await db.insert(snapshots).values({
      id: snap1Id,
      projectId: p1Id,
      version: 1,
      summary: '初始版本：三列任务看板 + window.atomsDB 持久化',
      source: 'seed',
      filesJson: SPRINTFLOW_FILES,
    });
    await db.insert(messages).values([
      {
        id: 'msg_demo_sf_1',
        projectId: p1Id,
        role: 'user',
        agentName: 'User',
        content: '帮我做一个高颜值的团队任务看板，支持待办/进行中/已完成三列流转、新建任务、筛选搜索，并将数据持久化到云端。',
        status: 'completed',
      },
      {
        id: 'msg_demo_sf_2',
        projectId: p1Id,
        role: 'assistant',
        agentName: 'Emma',
        route: 'build',
        content: '三列状态流转看板，接入 Neon Cloud DB 的 tasks 集合。',
        status: 'approved',
        metadataJson: {
          route: 'build',
          model: 'gemini-2.5-flash',
          durationMs: 2400,
          plan: {
            appName: 'SprintFlow 团队任务看板',
            summary: '面向敏捷研发团队的轻量化任务看板，所有任务通过 window.atomsDB 实时落库。',
            designStyle: '极简浅色工作台（Zinc 灰白层级 + Indigo 主色 + 清晰状态圆点）',
            features: [
              { id: 'f1', title: '三列状态看板', description: '待办 / 进行中 / 已完成一键流转', enabled: true },
              { id: 'f2', title: '新建与删除任务', description: '支持负责人、优先级设置并持久化', enabled: true },
              { id: 'f3', title: '搜索与优先级过滤', description: '顶部实时检索与完成率统计', enabled: true },
            ],
            collections: [{ name: 'tasks', fields: ['title', 'assignee', 'status', 'priority'], purpose: '云端持久化团队任务' }],
            plannedFiles: ['src/types.ts', 'src/components/TaskCard.tsx', 'src/App.tsx'],
          },
        },
      },
      {
        id: 'msg_demo_sf_3',
        projectId: p1Id,
        role: 'assistant',
        agentName: 'Alex',
        route: 'build',
        content: '已为你构建 SprintFlow 团队任务看板，并向 Cloud DB 的 `tasks` 集合初始化了 4 条真实任务。你可以直接操作预览卡片、切换至 Cloud DB 面板查看实时数据，或开启右上角「点选修改」精修界面。',
        status: 'completed',
        snapshotId: snap1Id,
        metadataJson: {
          route: 'build',
          routeReason: '新建应用全流程',
          model: 'gemini-2.5-pro',
          durationMs: 14800,
          fileChanges: [
            { path: 'src/types.ts', action: 'write', lines: 11 },
            { path: 'src/components/TaskCard.tsx', action: 'write', lines: 76 },
            { path: 'src/App.tsx', action: 'write', lines: 196 },
          ],
          dbInits: [{ collection: 'tasks', count: 4 }],
          suggestions: ['给看板增加按负责人筛选', '支持编辑已有任务标题', '新增暗黑模式切换开关'],
        },
      },
    ]);
    await db.insert(appRecords).values([
      { id: 'rec_sf_1', projectId: p1Id, collection: 'tasks', dataJson: { title: '接入 Visual Editor 选区与 0ms 文案编辑', assignee: 'Alex', status: 'done', priority: 'high' } },
      { id: 'rec_sf_2', projectId: p1Id, collection: 'tasks', dataJson: { title: '验证零 CDN 浏览器端 TSX 沙箱编译性能', assignee: 'Emma', status: 'done', priority: 'high' } },
      { id: 'rec_sf_3', projectId: p1Id, collection: 'tasks', dataJson: { title: '压测 Multi-Agent 流式解析器边界情况', assignee: 'Mike', status: 'doing', priority: 'high' } },
      { id: 'rec_sf_4', projectId: p1Id, collection: 'tasks', dataJson: { title: '补充上线文档与架构演进路线图', assignee: 'Yuet', status: 'todo', priority: 'medium' } },
    ]);
    console.log('[seed] Created featured project: SprintFlow (/s/sprintflow)');
  }

  // 2. Seed LedgerPulse Featured Project
  const p2Id = 'demo_ledgerpulse';
  const existing2 = await db.select().from(projects).where(eq(projects.id, p2Id)).limit(1);
  if (existing2.length === 0) {
    const snap2Id = 'snap_demo_ledgerpulse_v1';
    await db.insert(projects).values({
      id: p2Id,
      workspaceId: 'featured_system',
      title: 'LedgerPulse 个人记账仪表盘',
      description: '集成 Recharts 分类统计柱状图与 Neon Cloud DB 持久化的个人收支预算看板。',
      slug: 'ledgerpulse',
      publishedSnapshotId: snap2Id,
      publishedAt: new Date(),
      isFeatured: true,
    });
    await db.insert(snapshots).values({
      id: snap2Id,
      projectId: p2Id,
      version: 1,
      summary: '初始版本：Recharts 支出图表 + 预算进度 + 云端记账',
      source: 'seed',
      filesJson: LEDGERPULSE_FILES,
    });
    await db.insert(messages).values([
      {
        id: 'msg_demo_lp_1',
        projectId: p2Id,
        role: 'user',
        agentName: 'User',
        content: '做一个极简风格的个人记账与预算仪表盘，包含分类支出柱状图、新增支出表单与云端持久化明细。',
        status: 'completed',
      },
      {
        id: 'msg_demo_lp_2',
        projectId: p2Id,
        role: 'assistant',
        agentName: 'Alex',
        route: 'build',
        content: '已构建 LedgerPulse 个人记账仪表盘并初始化 5 笔云端消费记录。记一笔支出后会实时刷新柱状图并同步落库至 Cloud DB 的 `expenses` 集合。',
        status: 'completed',
        snapshotId: snap2Id,
        metadataJson: {
          route: 'build',
          routeReason: '新建应用全流程',
          model: 'gemini-2.5-pro',
          durationMs: 13200,
          fileChanges: [
            { path: 'src/types.ts', action: 'write', lines: 7 },
            { path: 'src/components/ExpenseChart.tsx', action: 'write', lines: 42 },
            { path: 'src/App.tsx', action: 'write', lines: 162 },
          ],
          dbInits: [{ collection: 'expenses', count: 5 }],
          suggestions: ['允许自定义本月预算上限', '新增按分类筛选明细列表', '增加一键导出 CSV 账单'],
        },
      },
    ]);
    await db.insert(appRecords).values([
      { id: 'rec_lp_1', projectId: p2Id, collection: 'expenses', dataJson: { title: 'Gemini API 与云服务月度账单', category: '工具订阅', amount: 145, date: '2026-12-20' } },
      { id: 'rec_lp_2', projectId: p2Id, collection: 'expenses', dataJson: { title: '团队午餐聚餐', category: '餐饮', amount: 186, date: '2026-12-21' } },
      { id: 'rec_lp_3', projectId: p2Id, collection: 'expenses', dataJson: { title: '机场快线与打车', category: '交通', amount: 92.5, date: '2026-12-22' } },
      { id: 'rec_lp_4', projectId: p2Id, collection: 'expenses', dataJson: { title: '精品手冲咖啡豆', category: '餐饮', amount: 128, date: '2026-12-23' } },
      { id: 'rec_lp_5', projectId: p2Id, collection: 'expenses', dataJson: { title: '机械键盘静音轴体', category: '购物', amount: 219, date: '2026-12-24' } },
    ]);
    console.log('[seed] Created featured project: LedgerPulse (/s/ledgerpulse)');
  }

  console.log('[seed] Done.');
}

seed().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
