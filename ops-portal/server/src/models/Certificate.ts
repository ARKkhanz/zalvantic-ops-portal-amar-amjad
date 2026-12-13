import mongoose, { Document, Schema } from 'mongoose';
import { IIntern } from './Intern';

export interface ICertificate extends Document {
  intern: mongoose.Types.ObjectId | IIntern;
  code: string;
  holderName: string;
  domain: string;
  cohortName: string;
  issuedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const certificateSchema = new Schema<ICertificate>(
  {
    intern: {
      type: Schema.Types.ObjectId,
      ref: 'Intern',
      required: [true, 'Intern reference is required'],
      unique: true,
    },
    code: {
      type: String,
      required: [true, 'Verification code is required'],
      unique: true,
      index: true,
      trim: true,
    },
    holderName: {
      type: String,
      required: [true, 'Holder name is required'],
      trim: true,
    },
    domain: {
      type: String,
      required: [true, 'Domain is required'],
      trim: true,
    },
    cohortName: {
      type: String,
      required: [true, 'Cohort name is required'],
      trim: true,
    },
    issuedAt: {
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

export const Certificate = mongoose.model<ICertificate>('Certificate', certificateSchema);
