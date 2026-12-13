import mongoose, { Document, Schema } from 'mongoose';

export type AuditActorRole = 'admin' | 'reviewer' | 'intern' | 'system' | 'anonymous';

export type AuditEntityType =
  | 'User'
  | 'Intern'
  | 'Cohort'
  | 'Task'
  | 'Submission'
  | 'Review'
  | 'Certificate'
  | 'System';

export interface IAuditLog extends Document {
  actor?: mongoose.Types.ObjectId | null;
  actorRole: AuditActorRole;
  action: string;
  entityType: AuditEntityType;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  createdAt: Date;
  updatedAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      enum: ['admin', 'reviewer', 'intern', 'system', 'anonymous'],
      required: true,
      default: 'system',
    },
    action: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    entityType: {
      type: String,
      enum: ['User', 'Intern', 'Cohort', 'Task', 'Submission', 'Review', 'Certificate', 'System'],
      required: true,
    },
    entityId: {
      type: String,
      default: undefined,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
    ip: {
      type: String,
      default: undefined,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ entityType: 1, action: 1, createdAt: -1 });

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
