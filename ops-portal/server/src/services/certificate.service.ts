import crypto from 'crypto';
import { AppError } from '../middleware/error.middleware';
import { recordAuditLog } from './audit.service';
import { sendCertificateIssuedEmail } from './email.service';
import { Certificate, ICertificate } from '../models/Certificate';
import { Cohort } from '../models/Cohort';
import { IIntern, Intern } from '../models/Intern';
import { Submission } from '../models/Submission';
import { Task } from '../models/Task';
import { IUser, User, UserRole } from '../models/User';
import { objectIdSchema } from './intern.service';
import { generateCertificatePdf } from './pdf.service';

const REQUIRED_APPROVED_WEEKS = 8;

function isPopulatedUser(user: IIntern['user']): user is IUser {
  return typeof user === 'object' && user !== null && 'name' in user;
}

function isPopulatedIntern(intern: ICertificate['intern']): intern is IIntern {
  return typeof intern === 'object' && intern !== null && 'domain' in intern;
}

export interface CertificateDTO {
  id: string;
  code: string;
  holderName: string;
  domain: string;
  cohortName: string;
  issuedAt: Date;
}

function toCertificateDTO(cert: ICertificate): CertificateDTO {
  return {
    id: cert._id.toString(),
    code: cert.code,
    holderName: cert.holderName,
    domain: cert.domain,
    cohortName: cert.cohortName,
    issuedAt: cert.issuedAt,
  };
}

async function getInternApprovedProgress(intern: IIntern): Promise<{
  approvedCount: number;
  requiredCount: number;
  cohortName: string;
}> {
  let cohortId = intern.cohortId;
  let cohortName = intern.cohort || 'Unassigned';

  if (!cohortId && intern.cohort && intern.cohort !== 'Unassigned') {
    const matched = await Cohort.findOne({ name: intern.cohort }).select('_id name');
    if (matched) {
      cohortId = matched._id;
      cohortName = matched.name;
    }
  } else if (cohortId) {
    const matched = await Cohort.findById(cohortId).select('name');
    if (matched) {
      cohortName = matched.name;
    }
  }

  if (!cohortId) {
    return { approvedCount: 0, requiredCount: REQUIRED_APPROVED_WEEKS, cohortName };
  }

  const tasks = await Task.find({
    cohort: cohortId,
    domain: intern.domain,
    weekNumber: { $gte: 1, $lte: REQUIRED_APPROVED_WEEKS },
  }).select('_id weekNumber');

  if (tasks.length === 0) {
    return { approvedCount: 0, requiredCount: REQUIRED_APPROVED_WEEKS, cohortName };
  }

  const taskWeekById = new Map<string, number>();
  for (const t of tasks) {
    taskWeekById.set(t._id.toString(), t.weekNumber);
  }

  const approvedSubmissions = await Submission.find({
    intern: intern._id,
    task: { $in: tasks.map((t) => t._id) },
    status: 'approved',
  }).select('task');

  const approvedWeeks = new Set<number>();
  for (const sub of approvedSubmissions) {
    const week = taskWeekById.get(sub.task.toString());
    if (week !== undefined) {
      approvedWeeks.add(week);
    }
  }

  return {
    approvedCount: approvedWeeks.size,
    requiredCount: REQUIRED_APPROVED_WEEKS,
    cohortName,
  };
}

export async function checkAndIssueCertificate(internId: string): Promise<{
  issued: boolean;
  newlyIssued: boolean;
  certificate: CertificateDTO | null;
  progress: { approvedCount: number; requiredCount: number };
}> {
  const validInternId = objectIdSchema.parse(internId);
  const intern = await Intern.findById(validInternId).populate('user', 'name email');
  if (!intern) {
    throw new AppError(404, 'Intern not found');
  }

  const existing = await Certificate.findOne({ intern: intern._id });
  if (existing) {
    return {
      issued: true,
      newlyIssued: false,
      certificate: toCertificateDTO(existing),
      progress: { approvedCount: REQUIRED_APPROVED_WEEKS, requiredCount: REQUIRED_APPROVED_WEEKS },
    };
  }

  const progress = await getInternApprovedProgress(intern);
  if (progress.approvedCount < REQUIRED_APPROVED_WEEKS) {
    return {
      issued: false,
      newlyIssued: false,
      certificate: null,
      progress: {
        approvedCount: progress.approvedCount,
        requiredCount: progress.requiredCount,
      },
    };
  }

  const holderName = isPopulatedUser(intern.user) ? intern.user.name : 'Intern';
  const code = crypto.randomBytes(24).toString('hex');

  const created = await Certificate.create({
    intern: intern._id,
    code,
    holderName,
    domain: intern.domain,
    cohortName: progress.cohortName,
    issuedAt: new Date(),
  });

  if (intern.status === 'active') {
    intern.status = 'completed';
    await intern.save();
  }

  await recordAuditLog({
    actor: null,
    actorRole: 'system',
    action: 'CERTIFICATE_ISSUED',
    entityType: 'Certificate',
    entityId: created._id.toString(),
    metadata: {
      internId: intern._id.toString(),
      code,
      domain: intern.domain,
      cohortName: progress.cohortName,
    },
  });

  const internEmail = isPopulatedUser(intern.user) ? intern.user.email : undefined;
  if (internEmail) {
    const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
    await sendCertificateIssuedEmail({
      to: internEmail,
      internName: holderName,
      domain: intern.domain,
      cohortName: progress.cohortName,
      code,
      verifyUrl: `${clientOrigin}/verify/${code}`,
    });
  }

  return {
    issued: true,
    newlyIssued: true,
    certificate: toCertificateDTO(created),
    progress: { approvedCount: REQUIRED_APPROVED_WEEKS, requiredCount: REQUIRED_APPROVED_WEEKS },
  };
}

export const issueCertificateForIntern = checkAndIssueCertificate;

export async function verifyCertificateByCode(code: string) {
  const trimmed = code.trim();
  if (!trimmed || trimmed.length < 8) {
    return { valid: false as const, message: 'Certificate not found' };
  }

  const cert = await Certificate.findOne({ code: trimmed });
  if (!cert) {
    return { valid: false as const, message: 'Certificate not found' };
  }

  return {
    valid: true as const,
    certificate: {
      code: cert.code,
      holderName: cert.holderName,
      domain: cert.domain,
      cohortName: cert.cohortName,
      issuedAt: cert.issuedAt,
    },
  };
}

export async function getMyCertificate(userId: string) {
  const intern = await Intern.findOne({ user: userId });
  if (!intern) {
    throw new AppError(404, 'Intern profile not found');
  }

  const cert = await Certificate.findOne({ intern: intern._id });
  const progress = await getInternApprovedProgress(intern);

  return {
    issued: Boolean(cert),
    certificate: cert ? toCertificateDTO(cert) : null,
    progress: {
      approvedCount: cert ? REQUIRED_APPROVED_WEEKS : progress.approvedCount,
      requiredCount: progress.requiredCount,
    },
  };
}

export async function getCertificatePdfBuffer(
  code: string,
  requester: { userId: string; role: UserRole }
): Promise<{ pdfBuffer: Buffer; code: string }> {
  const cert = await Certificate.findOne({ code: code.trim() }).populate('intern', 'user domain');
  if (!cert) {
    throw new AppError(404, 'Certificate not found');
  }

  if (requester.role === 'intern') {
    const internDoc = isPopulatedIntern(cert.intern) ? cert.intern : null;
    if (!internDoc || internDoc.user.toString() !== requester.userId) {
      throw new AppError(403, 'Forbidden: you can only download your own certificate');
    }
  } else if (requester.role === 'reviewer') {
    const reviewer = await User.findById(requester.userId).select('domains');
    if (reviewer?.domains && reviewer.domains.length > 0) {
      const allowed = reviewer.domains.map((d) => d.toLowerCase());
      if (!allowed.includes(cert.domain.toLowerCase())) {
        throw new AppError(403, 'Forbidden: you are not assigned to this domain');
      }
    }
  }

  const pdfBuffer = await generateCertificatePdf(cert);
  return { pdfBuffer, code: cert.code };
}

export async function listCertificates(requester: { userId: string; role: UserRole }) {
  const filter: Record<string, unknown> = {};

  if (requester.role === 'reviewer') {
    const reviewer = await User.findById(requester.userId).select('domains');
    if (reviewer?.domains && reviewer.domains.length > 0) {
      filter.domain = {
        $in: reviewer.domains.map(
          (d) => new RegExp(`^${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
        ),
      };
    }
  }

  const docs = await Certificate.find(filter).sort({ issuedAt: -1 });
  return {
    certificates: docs.map(toCertificateDTO),
    total: docs.length,
  };
}
