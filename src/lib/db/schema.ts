import {
  pgTable,
  text,
  boolean,
  integer,
  timestamp,
  jsonb,
  index,
} from 'drizzle-orm/pg-core';
import type { ProjectFile, MessageMetadata, SandboxBuildMeta } from '../types';

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    slug: text('slug').unique(),
    publishedSnapshotId: text('published_snapshot_id'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    sandboxName: text('sandbox_name'),
    isFeatured: boolean('is_featured').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_projects_workspace').on(t.workspaceId),
    index('idx_projects_featured').on(t.isFeatured),
  ]
);

export const snapshots = pgTable(
  'snapshots',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    summary: text('summary').notNull().default(''),
    source: text('source').notNull().default('agent'),
    filesJson: jsonb('files_json').$type<ProjectFile[]>().notNull(),
    compiledHtml: text('compiled_html'),
    buildLogs: text('build_logs'),
    sandboxMetaJson: jsonb('sandbox_meta_json').$type<SandboxBuildMeta>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_snapshots_project_version').on(t.projectId, t.version)]
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    agentName: text('agent_name').notNull().default('User'),
    route: text('route'),
    content: text('content').notNull().default(''),
    status: text('status').notNull().default('completed'),
    metadataJson: jsonb('metadata_json').$type<MessageMetadata>(),
    snapshotId: text('snapshot_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_messages_project_created').on(t.projectId, t.createdAt)]
);

export const appRecords = pgTable(
  'app_records',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    collection: text('collection').notNull(),
    dataJson: jsonb('data_json').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_app_records_project_col').on(t.projectId, t.collection)]
);
