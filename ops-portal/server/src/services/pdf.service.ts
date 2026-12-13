import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { ICertificate } from '../models/Certificate';

export async function generateCertificatePdf(certificate: ICertificate): Promise<Buffer> {
  const clientOrigin = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/+$/, '');
  const verifyUrl = `${clientOrigin}/verify/${certificate.code}`;

  const qrBuffer = await QRCode.toBuffer(verifyUrl, {
    width: 160,
    margin: 1,
  });

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 50,
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;

    // Outer border
    doc
      .lineWidth(3)
      .strokeColor('#1d4ed8')
      .rect(28, 28, pageWidth - 56, pageHeight - 56)
      .stroke();

    doc
      .lineWidth(1)
      .strokeColor('#93c5fd')
      .rect(38, 38, pageWidth - 76, pageHeight - 76)
      .stroke();

    // Header
    doc
      .fillColor('#1d4ed8')
      .font('Helvetica-Bold')
      .fontSize(14)
      .text('ZALVANTIC', 0, 72, { align: 'center', characterSpacing: 4 });

    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(30)
      .text('Internship Completion Certificate', 0, 104, { align: 'center' });

    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(14)
      .text('This is to certify that', 0, 165, { align: 'center' });

    // Holder Name
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(28)
      .text(certificate.holderName, 0, 198, { align: 'center' });

    // Track & Cohort
    doc
      .fillColor('#334155')
      .font('Helvetica')
      .fontSize(14)
      .text(
        `has successfully completed all 8 weekly milestones in the ${certificate.domain} track`,
        60,
        252,
        { align: 'center', width: pageWidth - 120 }
      );

    doc
      .fillColor('#475569')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(`Cohort: ${certificate.cohortName}`, 0, 282, { align: 'center' });

    const formattedDate = new Date(certificate.issuedAt).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    // Footer left: Issue Date & Verification Code
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(11)
      .text(`Issued On: ${formattedDate}`, 64, pageHeight - 150);

    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(10)
      .text(`Verification Code: ${certificate.code}`, 64, pageHeight - 130, {
        width: pageWidth - 280,
      });

    doc
      .fillColor('#2563eb')
      .font('Helvetica')
      .fontSize(9)
      .text(`Verify at: ${verifyUrl}`, 64, pageHeight - 110, {
        width: pageWidth - 280,
      });

    // Footer right: QR Code
    doc.image(qrBuffer, pageWidth - 200, pageHeight - 190, { width: 120, height: 120 });

    doc.end();
  });
}
