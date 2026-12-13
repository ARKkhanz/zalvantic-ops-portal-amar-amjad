import mongoose, { Document, Schema } from 'mongoose';
import { ICohort } from './Cohort';

export type LatePolicy = 'allow_late' | 'block_late';

export interface ITask extends Document {
  cohort: mongoose.Types.ObjectId | ICohort;
  domain: string;
  weekNumber: number;
  title: string;
  brief: string;
  releaseAt: Date;
  dueAt: Date;
  latePolicy: LatePolicy;
  gracePeriodHours: number;
  isReleased?: boolean;
  releasedNotifiedAt?: Date | null;
  closedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const taskSchema = new Schema<ITask>(
  {
    cohort: {
      type: Schema.Types.ObjectId,
      ref: 'Cohort',
      required: [true, 'Cohort reference is required'],
    },
    domain: {
      type: String,
      required: [true, 'Domain is required'],
      trim: true,
    },
    weekNumber: {
      type: Number,
      required: [true, 'Week number is required'],
      min: [1, 'Week number must be at least 1'],
      max: [8, 'Week number must be at most 8'],
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters long'],
    },
    brief: {
      type: String,
      required: [true, 'Brief is required'],
      trim: true,
    },
    releaseAt: {
      type: Date,
      required: [true, 'Release date is required'],
    },
    dueAt: {
      type: Date,
      required: [true, 'Due date is required'],
    },
    latePolicy: {
      type: String,
      enum: ['allow_late', 'block_late'],
      default: 'allow_late',
    },
    gracePeriodHours: {
      type: Number,
      default: 0,
      min: [0, 'Grace period hours cannot be negative'],
    },
    isReleased: {
      type: Boolean,
      default: false,
    },
    releasedNotifiedAt: {
      type: Date,
      default: null,
    },
    closedAt: {
      type: Date,
      default: null,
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

taskSchema.index({ cohort: 1, domain: 1, weekNumber: 1 }, { unique: true });

export const Task = mongoose.model<ITask>('Task', taskSchema);
