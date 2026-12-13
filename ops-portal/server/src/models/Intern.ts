import mongoose, { Document, Schema } from 'mongoose';
import { IUser } from './User';

export type InternStatus = 'active' | 'inactive' | 'completed' | 'dropped';

export interface IIntern extends Document {
  user: mongoose.Types.ObjectId | IUser;
  cohort: string;
  domain: string;
  status: InternStatus;
  createdAt: Date;
  updatedAt: Date;
}

const internSchema = new Schema<IIntern>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      unique: true,
    },
    cohort: {
      type: String,
      trim: true,
      default: 'Unassigned',
    },
    domain: {
      type: String,
      required: [true, 'Domain is required'],
      trim: true,
      minlength: [2, 'Domain must be at least 2 characters long'],
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'completed', 'dropped'],
      default: 'active',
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

export const Intern = mongoose.model<IIntern>('Intern', internSchema);
