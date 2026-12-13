import mongoose, { Document, Schema } from 'mongoose';
import { ISubmission } from './Submission';
import { IUser } from './User';

export type ReviewOutcome = 'approved' | 'changes_requested';

export interface ReviewScores {
  codeQuality: number;
  completeness: number;
  documentation: number;
  timeliness: number;
  totalScore: number;
}

export interface IReview extends Document {
  submission: mongoose.Types.ObjectId | ISubmission;
  reviewer: mongoose.Types.ObjectId | IUser;
  scores: ReviewScores;
  outcome: ReviewOutcome;
  feedback: string;
  reviewedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const reviewScoresSchema = new Schema<ReviewScores>(
  {
    codeQuality: { type: Number, required: true, min: 0, max: 10 },
    completeness: { type: Number, required: true, min: 0, max: 10 },
    documentation: { type: Number, required: true, min: 0, max: 10 },
    timeliness: { type: Number, required: true, min: 0, max: 10 },
    totalScore: { type: Number, required: true, min: 0, max: 40 },
  },
  { _id: false }
);

const reviewSchema = new Schema<IReview>(
  {
    submission: {
      type: Schema.Types.ObjectId,
      ref: 'Submission',
      required: [true, 'Submission reference is required'],
      unique: true,
    },
    reviewer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reviewer reference is required'],
    },
    scores: {
      type: reviewScoresSchema,
      required: true,
    },
    outcome: {
      type: String,
      enum: ['approved', 'changes_requested'],
      required: [true, 'Review outcome is required'],
    },
    feedback: {
      type: String,
      required: [true, 'Written feedback is required'],
      trim: true,
      minlength: [10, 'Feedback must be at least 10 characters long'],
    },
    reviewedAt: {
      type: Date,
      required: true,
      default: Date.now,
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

export const Review = mongoose.model<IReview>('Review', reviewSchema);
