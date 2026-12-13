import mongoose, { Document, Schema } from 'mongoose';

export type CohortStatus = 'upcoming' | 'active' | 'completed';

export interface ICohort extends Document {
  name: string;
  startDate: Date;
  domains: string[];
  status: CohortStatus;
  createdAt: Date;
  updatedAt: Date;
}

const cohortSchema = new Schema<ICohort>(
  {
    name: {
      type: String,
      required: [true, 'Cohort name is required'],
      unique: true,
      trim: true,
      minlength: [2, 'Cohort name must be at least 2 characters long'],
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    domains: {
      type: [String],
      required: [true, 'At least one domain is required'],
      validate: {
        validator: (arr: string[]) => Array.isArray(arr) && arr.length > 0,
        message: 'Cohort must have at least one domain',
      },
    },
    status: {
      type: String,
      enum: ['upcoming', 'active', 'completed'],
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

export const Cohort = mongoose.model<ICohort>('Cohort', cohortSchema);
