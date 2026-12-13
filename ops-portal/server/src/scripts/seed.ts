import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { Cohort, CohortStatus } from '../models/Cohort';
import { Intern, InternStatus } from '../models/Intern';
import { User, UserRole } from '../models/User';

dotenv.config();

const SALT_ROUNDS = 10;
const DEMO_PASSWORD = 'Password123!';

interface SeedUserSpec {
  name: string;
  email: string;
  role: UserRole;
  internProfile?: {
    domain: string;
    cohort: string;
    status: InternStatus;
  };
}

const SEED_USERS: SeedUserSpec[] = [
  {
    name: 'Alex Morgan',
    email: 'admin@example.com',
    role: 'admin',
  },
  {
    name: 'Jordan Lee',
    email: 'reviewer@example.com',
    role: 'reviewer',
  },
  {
    name: 'Maya Lin',
    email: 'maya.intern@example.com',
    role: 'intern',
    internProfile: {
      domain: 'MERN / MEAN Stack',
      cohort: 'Cohort 2026-Q1',
      status: 'active',
    },
  },
  {
    name: 'Liam Patel',
    email: 'liam.intern@example.com',
    role: 'intern',
    internProfile: {
      domain: 'AI / ML',
      cohort: 'Cohort 2026-Q1',
      status: 'active',
    },
  },
  {
    name: 'Sofia Gomez',
    email: 'sofia.intern@example.com',
    role: 'intern',
    internProfile: {
      domain: 'UI/UX Design',
      cohort: 'Cohort 2026-Q1',
      status: 'completed',
    },
  },
];

const SEED_COHORTS: Array<{
  name: string;
  startDate: Date;
  domains: string[];
  status: CohortStatus;
}> = [
  {
    name: 'Cohort 2026-Q1',
    startDate: new Date('2026-01-15'),
    domains: ['MERN / MEAN Stack', 'AI / ML', 'UI/UX Design', 'DevOps'],
    status: 'active',
  },
  {
    name: 'Cohort 2026-Q4',
    startDate: new Date('2026-10-01'),
    domains: ['MERN / MEAN Stack', 'AI / ML', 'UI/UX Design'],
    status: 'upcoming',
  },
];

async function runSeed(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI environment variable is required');
  }

  await mongoose.connect(mongoUri);
  console.log('Connected to MongoDB for seeding');

  const cohortMap = new Map<string, mongoose.Types.ObjectId>();
  for (const cohortSpec of SEED_COHORTS) {
    let cohortDoc = await Cohort.findOne({ name: cohortSpec.name });
    if (!cohortDoc) {
      cohortDoc = await Cohort.create(cohortSpec);
      console.log(`Created cohort: ${cohortSpec.name}`);
    } else {
      console.log(`Skipped existing cohort: ${cohortSpec.name}`);
    }
    cohortMap.set(cohortDoc.name, cohortDoc._id);
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, SALT_ROUNDS);

  for (const spec of SEED_USERS) {
    let user = await User.findOne({ email: spec.email });
    if (!user) {
      user = await User.create({
        name: spec.name,
        email: spec.email,
        passwordHash,
        role: spec.role,
      });
      console.log(`Created ${spec.role}: ${spec.email}`);
    } else {
      console.log(`Skipped existing ${spec.role}: ${spec.email}`);
    }

    if (spec.internProfile) {
      const existingIntern = await Intern.findOne({ user: user._id });
      const linkedCohortId = cohortMap.get(spec.internProfile.cohort) ?? null;
      if (!existingIntern) {
        await Intern.create({
          user: user._id,
          domain: spec.internProfile.domain,
          cohort: spec.internProfile.cohort,
          cohortId: linkedCohortId,
          status: spec.internProfile.status,
        });
        console.log(`  Created intern profile for ${spec.email} (${spec.internProfile.domain})`);
      }
    }
  }

  console.log('Seed completed. Demo password for all seeded users:', DEMO_PASSWORD);
  await mongoose.disconnect();
}

void runSeed()
  .then(() => process.exit(0))
  .catch(async (error: unknown) => {
    console.error('Seed failed:', error);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
