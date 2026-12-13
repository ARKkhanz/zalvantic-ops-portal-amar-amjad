import mongoose from 'mongoose';
import { AuditActorRole, AuditEntityType, AuditLog } from '../models/AuditLog';

export interface RecordAuditLogInput {
  actor?: string | mongoose.Types.ObjectId | null;
  actorRole: AuditActorRole;
  action: string;
  entityType: AuditEntityType;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'smtpPass',
  'authorization',
]);

function sanitizeMetadata(metadata?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!metadata) return undefined;
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEYS.has(key)) {
      sanitized[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      sanitized[key] = sanitizeMetadata(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  try {
    await AuditLog.create({
      actor: input.actor ? new mongoose.Types.ObjectId(String(input.actor)) : null,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: sanitizeMetadata(input.metadata),
      ip: input.ip,
    });
  } catch (error) {
    console.error('[AuditService] Failed to record audit log:', error);
  }
}

export interface AuditLogQuery {
  page?: number;
  limit?: number;
  action?: string;
  entityType?: string;
  actor?: string;
}

export async function getAuditLogs(query: AuditLogQuery) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = {};
  if (query.action) filter.action = query.action;
  if (query.entityType) filter.entityType = query.entityType;
  if (query.actor && mongoose.Types.ObjectId.isValid(query.actor)) {
    filter.actor = new mongoose.Types.ObjectId(query.actor);
  }

  const [logs, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actor', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);

  return {
    data: logs,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}
