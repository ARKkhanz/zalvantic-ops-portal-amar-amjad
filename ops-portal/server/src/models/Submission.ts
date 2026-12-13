import mongoose, { Document, Schema } from 'mongoose';
import { IIntern } from './Intern';
import { ITask } from './Task';

export type SubmissionStatus = 'submitted' | 'late' | 'approved' | 'changes_requested';

export interface ISubmission extends Document {
  task: mongoose.Types.ObjectId | ITask;
  intern: mongoose.Types.ObjectId | IIntern;
  links: string[];
  note: string;
  submittedAt: Date;
  isLate: boolean;
  status: SubmissionStatus;
  createdAt: Date;
  updatedAt: Date;
}

const submissionSchema = new Schema<ISubmission>(
  {
    task: {
      type: Schema.Types.ObjectId,
      ref: 'Task',
      required: [true, 'Task reference is required'],
    },
    intern: {
      type: Schema.Types.ObjectId,
      ref: 'Intern',
      required: [true, 'Intern reference is required'],
    },
    links: {
      type: [String],
      required: [true, 'At least one submission link is required'],
      validate: {
        validator: (arr: string[]) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one submission link is required',
      },
    },
    note: {
      type: String,
      trim: true,
      default: '',
    },
    submittedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    isLate: {
      type: Boolean,
      required: true,
      default: false,
    },
    status: {
      type: String,
      enum: ['submitted', 'late', 'approved', 'changes_requested'],
      default: 'submitted',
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

submissionSchema.index({ task: 1, intern: 1 }, { unique: true });

export const Submission = mongoose.model<ISubmission>('Submission', submissionSchema);
