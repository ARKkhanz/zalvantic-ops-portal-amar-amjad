import { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import {
  checkAndIssueCertificate,
  getCertificatePdfBuffer,
  getMyCertificate,
  listCertificates,
  verifyCertificateByCode,
} from '../services/certificate.service';

export async function verify(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await verifyCertificateByCode(String(req.params.code));
    if (!result.valid) {
      res.status(404).json(result);
      return;
    }
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user?.userId) throw new AppError(401, 'Unauthorized');
    const result = await getMyCertificate(req.user.userId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function issue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await checkAndIssueCertificate(String(req.params.internId));
    if (!result.issued) {
      res.status(400).json({
        message: 'Intern has not completed all 8 approved tasks yet',
        progress: result.progress,
      });
      return;
    }
    res.status(result.newlyIssued ? 201 : 200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function downloadPdf(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Unauthorized');
    const { pdfBuffer, code } = await getCertificatePdfBuffer(String(req.params.code), {
      userId: req.user.userId,
      role: req.user.role,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="zalvantic-certificate-${code}.pdf"`
    );
    res.status(200).send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Unauthorized');
    const result = await listCertificates({
      userId: req.user.userId,
      role: req.user.role,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
